-- Restricted session proof only. No enrollment, policy, release or scheduler.
-- A private operator creates a short-lived challenge for a designated account.
-- The signed-in test app proves possession of its exact Auth session.
create table wantiss_discovery_private.goodies_preview_session_proof(
 challenge_hash text primary key check(challenge_hash ~ '^[0-9a-f]{64}$'),
 account_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null check(isfinite(expires_at)),
 verified_session_id uuid references auth.sessions(id) on delete cascade,
 verified_at timestamptz,
 check((verified_session_id is null)=(verified_at is null))
);
alter table wantiss_discovery_private.goodies_preview_session_proof enable row level security;
revoke all on wantiss_discovery_private.goodies_preview_session_proof from public,anon,authenticated,service_role;
create index goodies_preview_proof_account_idx on wantiss_discovery_private.goodies_preview_session_proof(account_id);
create index goodies_preview_proof_session_idx on wantiss_discovery_private.goodies_preview_session_proof(verified_session_id);
-- Cover the four existing preview foreign keys flagged by performance advisors.
create index goodies_preview_audience_account_idx on wantiss_discovery_private.goodies_preview_audience(account_id);
create index goodies_preview_audience_session_idx on wantiss_discovery_private.goodies_preview_audience(session_id);
create index goodies_preview_mode_account_idx on wantiss_discovery_private.goodies_preview_session_mode(account_id);
create index goodies_preview_sources_business_idx on wantiss_discovery_private.goodies_preview_sources(business_id);

create function private.wantiss_goodies_preview_proof_v1(p_challenge uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_user uuid;v_session uuid;v_hash text;v_proof wantiss_discovery_private.goodies_preview_session_proof%rowtype;
begin
 begin v_user:=auth.uid();v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then return jsonb_build_object('code','AUTH_REQUIRED');end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' then return jsonb_build_object('code','AUTH_REQUIRED');end if;
 if p_challenge is null then return jsonb_build_object('code','UNAVAILABLE');end if;
 v_hash:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_challenge::text,'UTF8')),'hex');
 select * into v_proof from wantiss_discovery_private.goodies_preview_session_proof p where p.challenge_hash=v_hash and p.account_id=v_user for update;
 if not found or v_proof.expires_at<=pg_catalog.clock_timestamp() then return jsonb_build_object('code','UNAVAILABLE');end if;
 if not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=v_session and s.user_id=v_user
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp()) and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp()) and u.email_confirmed_at is not null)
 or not exists(select 1 from public.account_modes m where m.user_id=v_user and m.mode='buyer')
 or private.goodies_customer_can_access() is distinct from true then return jsonb_build_object('code','FORBIDDEN');end if;
 if v_proof.verified_session_id is not null then
  return jsonb_build_object('code',case when v_proof.verified_session_id=v_session then 'VERIFIED' else 'UNAVAILABLE' end);
 end if;
 update wantiss_discovery_private.goodies_preview_session_proof set verified_session_id=v_session,verified_at=pg_catalog.clock_timestamp()
 where challenge_hash=v_hash and account_id=v_user and verified_session_id is null;
 return jsonb_build_object('code','VERIFIED');
end$$;
create function public.wantiss_goodies_preview_proof_v1(p_challenge uuid)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select private.wantiss_goodies_preview_proof_v1(p_challenge)
$$;
revoke all on function private.wantiss_goodies_preview_proof_v1(uuid),public.wantiss_goodies_preview_proof_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function private.wantiss_goodies_preview_proof_v1(uuid),public.wantiss_goodies_preview_proof_v1(uuid) to authenticated;
