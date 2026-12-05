-- Phase 6.1 dual-mode preview candidate: disposable CI only; not installed.
-- Operator enrolls an exact session with inactive initial state. This is a
-- preview-only server context, NOT a global account-mode or role change.
create table wantiss_discovery_private.goodies_preview_session_mode(
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 account_id uuid not null references auth.users(id) on delete cascade,
 generation uuid not null default gen_random_uuid(),
 mode text not null default 'inactive' check(mode in ('inactive','buyer','business','courier')),
 expires_at timestamptz not null check(isfinite(expires_at))
);
alter table wantiss_discovery_private.goodies_preview_session_mode enable row level security;
revoke all on wantiss_discovery_private.goodies_preview_session_mode from public,anon,authenticated,service_role;

-- Shared worker/customer predicate. The dual-mode exception exists ONLY
-- for an operator-enrolled exact session whose authoritative mode is buyer.
-- An enrolled session must respect its mode even if account roles later change.
create function wantiss_discovery_private.goodies_preview_mode_ok(p_account uuid,p_session uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.account_modes a where a.user_id=p_account and a.mode='buyer')
 and (case when exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=p_session)
 then exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=p_session and m.account_id=p_account and m.mode='buyer' and m.expires_at>pg_catalog.now())
 else not exists(select 1 from public.account_modes a where a.user_id=p_account and a.mode<>'buyer') end)
 and not exists(select 1 from public.wantiss_admin_account_restrictions r where r.target_user_id=p_account and r.scope in ('all','GoodiesCustomer') and r.status='active' and r.starts_at<=pg_catalog.now() and (r.ends_at is null or r.ends_at>pg_catalog.now()))
$$;

-- Only the caller's exact authenticated session may read/change its mode.
-- No account/session IDs are accepted as arguments. No enrollment, role
-- registration, source or policy writes are exposed. CAS rejects replay.
-- Business/courier/inactive close preview; buyer requires existing enrollment
-- and policy. This is an explicit server-side choice, not UI/build attestation.
create function private.wantiss_goodies_preview_mode_v1(p_mode text,p_expected uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_user uuid;v_session uuid;v_mode wantiss_discovery_private.goodies_preview_session_mode%rowtype;v_generation uuid;
begin
 begin v_user:=auth.uid();v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then return jsonb_build_object('code','AUTH_REQUIRED');end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' or not exists(
 select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=v_session and s.user_id=v_user
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp()) and u.deleted_at is null
 and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp())
 ) then return jsonb_build_object('code','AUTH_REQUIRED');end if;
 if (p_mode is null and p_expected is not null) or (p_mode is not null and (p_expected is null or p_mode not in ('inactive','buyer','business','courier'))) then return jsonb_build_object('code','INVALID_REQUEST');end if;
 select * into v_mode from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=v_session and m.account_id=v_user for update;
 if not found then return jsonb_build_object('code','NOT_ENROLLED');end if;
 -- A session may have expired while waiting for the mode-row lock.
 if not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=v_session and s.user_id=v_user
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp()) and u.deleted_at is null
 and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp()))
 then return jsonb_build_object('code','AUTH_REQUIRED');end if;
 if p_mode is null then return jsonb_build_object('code','OK','mode',case when v_mode.expires_at>pg_catalog.clock_timestamp() then v_mode.mode else 'inactive' end,'generation',v_mode.generation);end if;
 if v_mode.generation is distinct from p_expected then return jsonb_build_object('code','CONTEXT_CHANGED');end if;
 if p_mode='buyer' and (
 v_mode.expires_at<=pg_catalog.clock_timestamp()
 or not exists(select 1 from public.account_modes a where a.user_id=v_user and a.mode='buyer')
 or private.goodies_customer_can_access() is distinct from true
 or not exists(select 1 from wantiss_discovery_private.goodies_preview_audience a
 join wantiss_discovery_private.feature_release_current c on c.revision=a.revision
 cross join lateral wantiss_discovery_private.goodies_preview_policy(c.market_id) p
 where p.revision=a.revision and a.account_id=v_user and a.session_id=v_session
 and a.expires_at>pg_catalog.clock_timestamp() and p.expires_at>pg_catalog.clock_timestamp())
 ) then return jsonb_build_object('code','FORBIDDEN');end if;
 -- Non-buyer transitions only close preview, never grant those roles.
 update wantiss_discovery_private.goodies_preview_session_mode m
 set mode=p_mode,generation=pg_catalog.gen_random_uuid()
 where m.session_id=v_session and m.account_id=v_user and m.generation=p_expected returning m.generation into v_generation;
 if not found then return jsonb_build_object('code','CONTEXT_CHANGED');end if;
 return jsonb_build_object('code','OK','mode',p_mode,'generation',v_generation);
end$$;
create function public.wantiss_goodies_preview_mode_v1(p_mode text,p_expected uuid)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select private.wantiss_goodies_preview_mode_v1(p_mode,p_expected)
$$;
revoke all on function wantiss_discovery_private.goodies_preview_mode_ok(uuid,uuid),private.wantiss_goodies_preview_mode_v1(text,uuid),public.wantiss_goodies_preview_mode_v1(text,uuid) from public,anon,authenticated,service_role;
grant execute on function private.wantiss_goodies_preview_mode_v1(text,uuid),public.wantiss_goodies_preview_mode_v1(text,uuid) to authenticated;

create or replace function wantiss_discovery_private.goodies_preview_buyer_grant(p_market uuid)
returns table(grant_id uuid,valid_until timestamptz)
language plpgsql stable security invoker set search_path='' as $$
declare v_user uuid;v_session uuid;
begin
 begin
  v_user:=auth.uid();v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then return;end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' then return;end if;
 if not wantiss_discovery_private.goodies_preview_mode_ok(v_user,v_session) or private.goodies_customer_can_access() is distinct from true then return;end if;
 return query select a.grant_id,least(a.expires_at,p.expires_at,coalesce(s.not_after,'infinity'::timestamptz),coalesce((select m.expires_at from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=v_session and m.account_id=v_user),'infinity'::timestamptz))
 from wantiss_discovery_private.goodies_preview_policy(p_market) p
 join wantiss_discovery_private.goodies_preview_audience a on a.revision=p.revision
 join auth.sessions s on s.id=a.session_id and s.user_id=a.account_id
 join auth.users u on u.id=s.user_id
 where a.account_id=v_user and a.session_id=v_session and a.expires_at>pg_catalog.now()
 and (s.not_after is null or s.not_after>pg_catalog.now())
 and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=pg_catalog.now());
end$$;

create or replace function wantiss_discovery_private.feed_context(p_market uuid)
returns table(account_id uuid,session_id uuid,market_id uuid,context_revision text,valid_until timestamptz,error_code text)
language plpgsql stable security invoker set search_path='' as $$
declare v_user uuid;v_session uuid;v_pref uuid;v_pref_time timestamptz;v_session_end timestamptz;v_boundary timestamptz;v_policy jsonb;v_error text;v_revision text;v_until timestamptz;v_preview uuid;v_preview_until timestamptz;v_preview_sources jsonb;v_mode_generation uuid;
begin
 begin
  v_user:=auth.uid();
  v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then v_user:=null;v_session:=null;end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' then v_error:='AUTH_REQUIRED';
 else
  select s.not_after into v_session_end from auth.sessions s join auth.users u on u.id=s.user_id
  where s.id=v_session and s.user_id=v_user and (s.not_after is null or s.not_after>pg_catalog.now())
  and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=pg_catalog.now());
  if not found then v_error:='AUTH_REQUIRED';
  elsif not exists(select 1 from public.account_modes a where a.user_id=v_user and a.mode='buyer') or not private.goodies_customer_can_access() then v_error:='FORBIDDEN';
  elsif p_market is null or not exists(select 1 from public.wantiss_shopping_markets m where m.market_id=p_market and m.is_listed) then v_error:='MARKET_UNAVAILABLE';
  else
   select p.market_id,p.updated_at into v_pref,v_pref_time from public.wantiss_shopping_preferences p where p.user_id=v_user;
   if v_pref is not null and v_pref<>p_market then v_error:='CONTEXT_CHANGED';end if;
  end if;
 end if;
 if v_error is not null then return query select null::uuid,null::uuid,null::uuid,null::text,null::timestamptz,v_error;return;end if;
 -- Future start/expiry of existing customer restrictions caps presentation TTL.
 select min(x.boundary) into v_boundary from public.wantiss_admin_account_restrictions r
 cross join lateral (values(r.starts_at),(r.ends_at)) x(boundary)
 where r.target_user_id=v_user and r.scope in ('all','GoodiesCustomer') and r.status='active' and x.boundary>pg_catalog.now();
 select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(c.feature,c.revision) order by c.feature) into v_policy from wantiss_discovery_private.feature_release_current c where c.market_id=p_market;
 v_revision:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(v_user,v_session,p_market,v_pref,v_pref_time,v_policy)::text,'UTF8')),'hex');
 v_until:=least(pg_catalog.now()+interval '5 seconds',coalesce(v_session_end,'infinity'::timestamptz),coalesce(v_boundary,'infinity'::timestamptz));
 select g.grant_id,g.valid_until into v_preview,v_preview_until from wantiss_discovery_private.goodies_preview_buyer_grant(p_market) g;
 if found then
  -- Source enrollment changes invalidate preview contexts and cursors too.
  select pg_catalog.jsonb_agg(s.business_id order by s.business_id) into v_preview_sources
  from wantiss_discovery_private.goodies_preview_policy(p_market) p
  join wantiss_discovery_private.goodies_preview_sources s on s.revision=p.revision;
  select m.generation into v_mode_generation from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=v_session and m.account_id=v_user;
  v_revision:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(v_revision,v_preview,v_preview_until,v_preview_sources,v_mode_generation)::text,'UTF8')),'hex');
  v_until:=least(v_until,v_preview_until);
 end if;
 return query select v_user,v_session,p_market,v_revision,v_until,null::text;
end$$;

create or replace function wantiss_discovery_private.goodies_preview_worker_ready(p_market uuid,p_business uuid)
returns uuid language sql stable security invoker set search_path='' as $$
 select p.revision from wantiss_discovery_private.goodies_preview_policy(p_market) p
 join wantiss_discovery_private.goodies_preview_sources src on src.revision=p.revision and src.business_id=p_business
 where p.expires_at>pg_catalog.clock_timestamp()
 and exists(select 1 from wantiss_discovery_private.goodies_regional_eligibility(p_business) g where g.eligible and g.market_id=p_market)
 and (select count(*) from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('product','merchant') and enabled)=2
 and exists(select 1 from wantiss_discovery_private.goodies_preview_audience a
 join auth.sessions s on s.id=a.session_id and s.user_id=a.account_id
 join auth.users u on u.id=s.user_id
 where a.revision=p.revision and a.expires_at>pg_catalog.clock_timestamp()
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp())
 and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp())
 and wantiss_discovery_private.goodies_preview_mode_ok(u.id,s.id)
 and not exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=s.id and m.expires_at<=pg_catalog.clock_timestamp()))
$$;
