-- 5.12–5.17 shared discovery completion package. All providers and approvals
-- remain gated. No domain/payment/market/source mutation or worker scheduling.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.feature_release_current)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception 'Expected gated empty index without active policy/claims';end if;
end$$;

-- 5.14/5.15: existing composite PK is the canonical identity. Explicit UUID
-- canonicalization on Goodies rows prevents case/format aliases; other adapters
-- retain opaque IDs. Indexes serve keyset, reverse dependencies and due work.
alter table wantiss_discovery_private.ref_work add constraint goodies_ref_canonical_uuid check(feature<>'goodies' or source_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
create index discovery_market_keyset_idx on wantiss_discovery_private.candidate_markets(market_id,feature,kind,source_id);
create index discovery_scope_reverse_idx on wantiss_discovery_private.candidate_scopes(scope_type,scope_id,feature,kind,source_id);
create index discovery_merchant_product_idx on wantiss_discovery_private.candidates(merchant_source_id,source_id) where feature='goodies' and kind='product';
create index discovery_due_ref_idx on wantiss_discovery_private.ref_work(feature,next_attempt_at,kind,source_id) where dirty;
create index discovery_due_scope_idx on wantiss_discovery_private.scope_work(scope_type,next_attempt_at,scope_id) where dirty;

-- 5.12: narrow source title and timestamp, not raw source JSON, descriptions,
-- coordinates, private contacts, media URLs or unverified category mapping.
create function wantiss_discovery_private.goodies_projection(p_kind text,p_id uuid)
returns table(title text,source_updated_at timestamptz,business_id uuid)
language sql stable security invoker set search_path='' as $$
 select q.title,q.changed,q.business_id from (
 select pg_catalog.btrim(p.name) title,p.updated_at changed,p.business_id from public.goodies_products p where p_kind='product' and p.id=p_id
 union all
 select pg_catalog.btrim(coalesce(nullif(pg_catalog.btrim(s.store_name),''),b.name)),s.updated_at,s.business_id
 from public.goodies_store_schedules s join public.businesses b on b.id=s.business_id where p_kind='merchant' and s.business_id=p_id
 ) q where char_length(q.title) between 1 and 512 and q.title !~ '[[:cntrl:]]' and pg_catalog.isfinite(q.changed) and q.changed<=pg_catalog.now()
$$;

-- Positive projection is atomic with exact source, merchant scope, adapter,
-- market, policy revision and lease validation. No caller-supplied commercial
-- fields. Repeated claims cannot create duplicate candidates or mappings.
create function wantiss_discovery_private.finish_goodies_projection(p_kind text,p_id uuid,p_token uuid,p_claim uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r record;p record;v_market uuid;v_release uuid;v_adapter integer;
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null then return false;end if;
 select * into r from wantiss_discovery_private.goodies_ref_revision(p_kind,p_id);
 if not found then return false;end if;
 v_market:=wantiss_discovery_private.goodies_ref_market(p_kind,p_id);
 v_release:=wantiss_discovery_private.discovery_projection_revision('goodies',v_market);
 if not wantiss_discovery_private.lock_current_goodies_release_claim(p_kind,p_id,p_token,p_claim,r.business_id,r.scope_token,r.source_revision,v_market,v_release) then return false;end if;
 select * into p from wantiss_discovery_private.goodies_projection(p_kind,p_id);
 if not found or p.business_id is distinct from r.business_id then return false;end if;
 select adapter_version into strict v_adapter from wantiss_discovery_private.source_adapters where feature='goodies' and kind=p_kind;
 insert into wantiss_discovery_private.candidates(feature,kind,source_id,ref_token,adapter_version,source_revision,source_updated_at,search_title,merchant_source_id,release_revision)
 values('goodies',p_kind,p_id::text,p_token,v_adapter,r.source_revision,p.source_updated_at,p.title,r.business_id::text,v_release)
 on conflict(feature,kind,source_id) do update set ref_token=excluded.ref_token,adapter_version=excluded.adapter_version,source_revision=excluded.source_revision,source_updated_at=excluded.source_updated_at,indexed_at=pg_catalog.clock_timestamp(),search_title=excluded.search_title,merchant_source_id=excluded.merchant_source_id,release_revision=excluded.release_revision;
 delete from wantiss_discovery_private.candidate_markets where feature='goodies' and kind=p_kind and source_id=p_id::text;
 delete from wantiss_discovery_private.candidate_categories where feature='goodies' and kind=p_kind and source_id=p_id::text;
 delete from wantiss_discovery_private.candidate_scopes where feature='goodies' and kind=p_kind and source_id=p_id::text;
 insert into wantiss_discovery_private.candidate_markets values('goodies',p_kind,p_id::text,v_market);
 insert into wantiss_discovery_private.candidate_scopes values('goodies',p_kind,p_id::text,'goodiesMerchant',r.business_id::text,r.scope_token);
 if wantiss_discovery_private.lock_discovery_release('goodies',v_market) is distinct from v_release then raise exception 'Release expired during finalization' using errcode='40001';end if;
 update wantiss_discovery_private.ref_work set dirty=false,claim_token=null,lease_until=null,last_error_code=null,completed_at=pg_catalog.clock_timestamp()
 where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp();
 if not found then raise exception 'Projection lease expired' using errcode='40001';end if;
 return true;
end$$;

-- 5.13: opaque, owner/session/context-bound short-lived keyset continuation.
-- No result payload, raw query, price or preference is persisted. Cursor is
-- reusable for retries, no mutable sort keys or offsets. Scan budget prevents
-- unbounded per-request validation; a partial page can have zero entries.
create table wantiss_discovery_private.feed_cursors(
 token uuid primary key default gen_random_uuid(),
 account_id uuid not null,
 session_id uuid not null,
 market_id uuid not null,
 context_revision text not null check(context_revision ~ '^[0-9a-f]{64}$'),
 generation uuid not null,
 after_kind text not null check(after_kind in ('merchant','product')),
 after_source text collate "C" not null check(after_source ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 expires_at timestamptz not null,
 issued_at timestamptz not null default clock_timestamp()
);
alter table wantiss_discovery_private.feed_cursors enable row level security;
revoke all on wantiss_discovery_private.feed_cursors from public,anon,authenticated,service_role;
create index discovery_cursor_session_idx on wantiss_discovery_private.feed_cursors(session_id,issued_at,token);
create index discovery_cursor_expiry_idx on wantiss_discovery_private.feed_cursors(expires_at,token);

create function wantiss_discovery_private.feed_error(p_code text,p_retry boolean default false)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select pg_catalog.jsonb_build_object('code',p_code,'retryable',p_retry,'requestId',pg_catalog.gen_random_uuid()::text)
$$;
create function wantiss_discovery_private.feed_utc(p_at timestamptz)
returns text language sql stable security invoker set search_path='' as $$
 select pg_catalog.to_char(p_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- Auth context always derives account/session from signed gateway claims and
-- checks live auth session/user and buyer entitlement. Existing role grants
-- do not establish buyer eligibility. No client owner/mode/price input.
-- Selected listed market is intent, not auth: saved preference wins; when
-- none exists, accept listed client effective choice (device/fallback resolver
-- remains Phase 1). Delisted saved choice requires existing preference flow.
create function wantiss_discovery_private.feed_context(p_market uuid)
returns table(account_id uuid,session_id uuid,market_id uuid,context_revision text,valid_until timestamptz,error_code text)
language plpgsql stable security invoker set search_path='' as $$
declare v_user uuid;v_session uuid;v_pref uuid;v_pref_time timestamptz;v_session_end timestamptz;v_boundary timestamptz;v_policy jsonb;v_error text;v_revision text;v_until timestamptz;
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
 return query select v_user,v_session,p_market,v_revision,v_until,null::text;
end$$;

-- 5.12: server-only live listing projection. All hard checks before emitting
-- entries; no OTC claims without a customer/legal contract, no product media
-- until verified dimensions/route and media rights in 6.1. A current candidate
-- is a hint, not price/title/availability authority.
create function wantiss_discovery_private.goodies_feed_entry(p_kind text,p_id uuid,p_market uuid,p_until timestamptz)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare c record;p record;v_av record;v_merch record;v_release record;v_price jsonb;v_ref jsonb;v_until timestamptz;v_entry jsonb;
begin
 if not wantiss_discovery_private.goodies_candidate_for_surface(p_kind,p_id,p_market,'discover') then return null;end if;
 select * into c from wantiss_discovery_private.candidates where feature='goodies' and kind=p_kind and source_id=p_id::text;
 select * into p from wantiss_discovery_private.goodies_projection(p_kind,p_id);
 if not found or p.title is distinct from c.search_title or p.source_updated_at is distinct from c.source_updated_at then return null;end if;
 -- Conservative initial public standard-product slice. Existing OTC is not
 -- declared illegal; omitted pending feature-specific customer admission.
 if p_kind='product' then
  if not exists(select 1 from public.goodies_products x where x.id=p_id and x.restriction='none') then return null;end if;
  v_price:=wantiss_discovery_private.goodies_base_price(p_kind,p_id);
  if v_price is null then return null;end if;
 elsif not exists(select 1 from public.goodies_products x where x.business_id=p_id and x.restriction='none'
  and wantiss_discovery_private.goodies_stock_eligible(x.review_status,x.is_available,x.stock,x.restriction,x.name,x.description)
  and wantiss_discovery_private.goodies_usd_minor(x.price) is not null) then return null;
 end if;
 select * into strict v_av from wantiss_discovery_private.goodies_availability_at(p_kind,p_id,pg_catalog.now());
 select * into strict v_merch from wantiss_discovery_private.goodies_merchant_eligibility(p.business_id);
 select * into strict v_release from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'discover');
 if not v_av.eligible or not v_merch.eligible or not v_release.allowed then return null;end if;
 v_until:=least(p_until,coalesce(v_merch.next_recheck_at,'infinity'::timestamptz),coalesce(v_release.policy_expires_at,'infinity'::timestamptz));
 if v_until<=pg_catalog.now() then return null;end if;
 v_ref:=pg_catalog.jsonb_build_object('feature','goodies','kind',p_kind,'sourceId',p_id::text);
 v_entry:=pg_catalog.jsonb_build_object('ref',v_ref,'sourceRevision',c.source_revision,'title',p.title,'categoryIds','[]'::jsonb,'media','[]'::jsonb,'availability',v_av.availability,'marketIds',pg_catalog.jsonb_build_array(p_market::text),'sourceUpdatedAt',wantiss_discovery_private.feed_utc(p.source_updated_at),'observedAt',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(v_until),'target',pg_catalog.jsonb_build_object('type','listing','ref',v_ref));
 if v_price is not null then v_entry:=v_entry||pg_catalog.jsonb_build_object('price',v_price);end if;
 return pg_catalog.jsonb_build_object('type','listing','entryId',pg_catalog.jsonb_build_array('goodies',p_kind,p_id::text)::text,'listing',v_entry);
end$$;

-- Existing non-exposed private schema owns the two gateway functions, with
-- fixed search_path and explicit auth checks. Public wrappers are invokers,
-- only authenticated EXECUTE. No direct grant to discovery schema/tables.
create function private.wantiss_discovery_context_v1(p_market uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c record;
begin
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code);end if;
 return pg_catalog.jsonb_build_object('v',1,'marketId',c.market_id,'contextRevision',c.context_revision,'serverTime',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(c.valid_until));
end$$;

create function private.wantiss_discovery_feed_v1(p_market uuid,p_request jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare c record;v_cursor wantiss_discovery_private.feed_cursors%rowtype;v_limit integer;v_input uuid;v_after_kind text:='';v_after_source text:='';v_gen uuid;v_next uuid;v_entry jsonb;v_entries jsonb:='[]';v_count integer:=0;v_scan integer:=0;v_more boolean:=false;r record;v_expiry timestamptz;v_valid timestamptz;
begin
 -- Bounded supported channel only. No ranking/filter semantics invented.
 if p_request is null or pg_catalog.jsonb_typeof(p_request)<>'object' or pg_catalog.octet_length(p_request::text)>8192 then return wantiss_discovery_private.feed_error('INVALID_REQUEST');end if;
 if exists(select 1 from pg_catalog.jsonb_object_keys(p_request) k where k not in ('v','channel','contextRevision','limit','cursor')) or p_request->'v' is distinct from '1'::jsonb or p_request->>'channel' is distinct from 'forYou'
 or pg_catalog.jsonb_typeof(p_request->'limit') is distinct from 'number' or coalesce(p_request->>'limit','') !~ '^([1-9]|[1-3][0-9]|40)$'
 or pg_catalog.jsonb_typeof(p_request->'contextRevision') is distinct from 'string' or coalesce(p_request->>'contextRevision','') !~ '^[0-9a-f]{64}$'
 then return wantiss_discovery_private.feed_error('INVALID_REQUEST');end if;
 v_limit:=(p_request->>'limit')::integer;
 if p_request?'cursor' then
  if pg_catalog.jsonb_typeof(p_request->'cursor') is distinct from 'string' or coalesce(p_request->>'cursor','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return wantiss_discovery_private.feed_error('INVALID_REQUEST');end if;
  v_input:=(p_request->>'cursor')::uuid;
 end if;
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code);end if;
 if c.context_revision<>p_request->>'contextRevision' then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED');end if;
 if not exists(select 1 from wantiss_discovery_private.source_adapters a where a.feature='goodies' and a.enabled)
 or not exists(select 1 from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'discover') where allowed) then return wantiss_discovery_private.feed_error('UNAVAILABLE');end if;
 -- Serialize cursor creation per session, never accept arbitrary offset.
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(c.session_id::text,551200)) then return wantiss_discovery_private.feed_error('RATE_LIMITED',true);end if;
 v_gen:=pg_catalog.gen_random_uuid();v_expiry:=pg_catalog.now()+interval '60 seconds';
 if v_input is not null then
  select * into v_cursor from wantiss_discovery_private.feed_cursors t where t.token=v_input and t.account_id=c.account_id and t.session_id=c.session_id and t.market_id=p_market and t.context_revision=c.context_revision and t.expires_at>pg_catalog.now();
  if not found then return wantiss_discovery_private.feed_error('CURSOR_EXPIRED');end if;
  v_after_kind:=v_cursor.after_kind;v_after_source:=v_cursor.after_source;v_gen:=v_cursor.generation;v_expiry:=v_cursor.expires_at;
 end if;
 v_valid:=c.valid_until;
 -- Identity keyset is immutable across revisions. Newly inserted earlier
 -- identities wait for refresh. Scan at most 200 hints + one lookahead.
 for r in select m.kind,m.source_id from wantiss_discovery_private.candidate_markets m
 where m.market_id=p_market and m.feature='goodies' and (m.kind,m.source_id)>(v_after_kind collate "C",v_after_source collate "C")
 order by m.kind,m.source_id limit 201
 loop
  if v_scan=200 or v_count=v_limit then v_more:=true;exit;end if;
  v_scan:=v_scan+1;v_after_kind:=r.kind;v_after_source:=r.source_id;
  v_entry:=wantiss_discovery_private.goodies_feed_entry(r.kind,r.source_id::uuid,p_market,c.valid_until);
  if v_entry is not null then
   v_entries:=v_entries||pg_catalog.jsonb_build_array(v_entry);v_count:=v_count+1;
   v_valid:=least(v_valid,(v_entry->'listing'->>'validUntil')::timestamptz);
  end if;
 end loop;
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code);end if;
 if c.context_revision<>p_request->>'contextRevision' then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED');end if;
 if not exists(select 1 from wantiss_discovery_private.source_adapters a where a.feature='goodies' and a.enabled) or not exists(select 1 from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'discover') where allowed) then return wantiss_discovery_private.feed_error('UNAVAILABLE');end if;
 v_valid:=least(v_valid,c.valid_until);
 if v_valid<=pg_catalog.clock_timestamp() then return wantiss_discovery_private.feed_error('TEMPORARY_FAILURE',true);end if;
 if v_more then
  delete from wantiss_discovery_private.feed_cursors t where t.session_id=c.session_id and t.expires_at<=pg_catalog.now();
  -- Bound retained cursors per session. Retry of an evicted token refreshes.
  delete from wantiss_discovery_private.feed_cursors t where t.token in (select z.token from wantiss_discovery_private.feed_cursors z where z.session_id=c.session_id order by z.issued_at desc,z.token desc offset 31);
  insert into wantiss_discovery_private.feed_cursors(account_id,session_id,market_id,context_revision,generation,after_kind,after_source,expires_at)
  values(c.account_id,c.session_id,p_market,c.context_revision,v_gen,v_after_kind,v_after_source,v_expiry) returning token into v_next;
 end if;
 return pg_catalog.jsonb_build_object('v',1,'channel','forYou','requestId',pg_catalog.gen_random_uuid()::text,'contextRevision',c.context_revision,'generation',v_gen::text,'serverTime',wantiss_discovery_private.feed_utc(pg_catalog.now()),'entries',v_entries,'nextCursor',v_next,'hasMore',v_more,'coverage','partial','unavailableFeatures',pg_catalog.to_jsonb(array['woulib','services','globiz','konsoliss','stayz','flyz','habita','rideza','frenzies','artsLits','streamz','gatherz','glowz','prezo','topup','dealz','bidz','lutz','sourcingPlus']),'validUntil',wantiss_discovery_private.feed_utc(v_valid));
end$$;
create function public.wantiss_discovery_context_v1(p_market uuid)
returns jsonb language sql stable security invoker set search_path='' as $$select private.wantiss_discovery_context_v1(p_market)$$;
create function public.wantiss_discovery_feed_v1(p_market uuid,p_request jsonb)
returns jsonb language sql volatile security invoker set search_path='' as $$select private.wantiss_discovery_feed_v1(p_market,p_request)$$;
revoke all on function private.wantiss_discovery_context_v1(uuid),private.wantiss_discovery_feed_v1(uuid,jsonb),public.wantiss_discovery_context_v1(uuid),public.wantiss_discovery_feed_v1(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.wantiss_discovery_context_v1(uuid),private.wantiss_discovery_feed_v1(uuid,jsonb),public.wantiss_discovery_context_v1(uuid),public.wantiss_discovery_feed_v1(uuid,jsonb) to authenticated;

-- 5.16: bounded two-way reconciliation, private only. Source scan repairs
-- missed refs/scope; ref scan removes structurally withdrawn candidates and
-- requeues stale or missing projections. Never delete actual source rows.
-- No active lease stolen, no automatic scheduler or provider activation.
create function wantiss_discovery_private.reconcile_goodies_batch(p_direction text,p_kind text,p_after uuid,p_limit integer)
returns table(scanned integer,requeued integer,withdrawn integer,next_after uuid,finished boolean)
language plpgsql security invoker set search_path='' as $$
declare v_id uuid;v_last uuid;v_count integer:=0;v_queue integer:=0;v_drop integer:=0;v_more boolean:=false;v_state record;v_work record;v_candidate boolean;v_inserted integer;
begin
 if p_direction is null or p_direction not in ('source','ref') or p_kind is null or p_kind not in ('product','merchant') or p_limit is null or p_limit not between 1 and 50 then raise exception 'Invalid reconciliation bounds' using errcode='22023';end if;
 perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind=p_kind and enabled for share;
 if not found then return query select 0,0,0,null::uuid,true;return;end if;
 if pg_catalog.row_security_active('public.goodies_products'::pg_catalog.regclass) or pg_catalog.row_security_active('public.goodies_store_schedules'::pg_catalog.regclass) then raise exception 'Authoritative reconciliation visibility required' using errcode='42501';end if;
 -- One reconciliation transaction per kind; source writes still win through
 -- generation checks. Do not lock source rows while holding work rows.
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('goodies:'||p_kind,551600)) then raise exception 'Reconciliation busy' using errcode='55P03';end if;
 for v_id in
 select x.id from (
 (select p.id from public.goodies_products p where p_direction='source' and p_kind='product' and (p_after is null or p.id>p_after) order by p.id limit p_limit+1)
 union all
 (select s.business_id from public.goodies_store_schedules s where p_direction='source' and p_kind='merchant' and (p_after is null or s.business_id>p_after) order by s.business_id limit p_limit+1)
 union all
 (select w.source_id::uuid from wantiss_discovery_private.ref_work w where p_direction='ref' and w.feature='goodies' and w.kind=p_kind and (p_after is null or w.source_id>p_after::text collate "C") order by w.source_id limit p_limit+1)
 ) x order by x.id limit p_limit+1
 loop
  if v_count=p_limit then v_more:=true;exit;end if;
  v_count:=v_count+1;v_last:=v_id;
  select * into strict v_state from wantiss_discovery_private.goodies_withdrawal_state(p_kind,v_id);
  -- Scope repair before ref lock preserves established lock order.
  if v_state.reason is null and v_state.scope_token is null then perform wantiss_discovery_private.enqueue_goodies_merchant_scope(v_state.business_id);end if;
  select * into v_work from wantiss_discovery_private.ref_work t where t.feature='goodies' and t.kind=p_kind and t.source_id=v_id::text for update skip locked;
  if not found and exists(select 1 from wantiss_discovery_private.ref_work t where t.feature='goodies' and t.kind=p_kind and t.source_id=v_id::text) then continue;end if;
  if v_work.claim_token is not null and v_work.lease_until>pg_catalog.clock_timestamp() then continue;end if;
  -- Re-read authoritative state after acquiring the ref lock; an intervening
  -- source commit must not be treated as obsolete withdrawal.
  select * into strict v_state from wantiss_discovery_private.goodies_withdrawal_state(p_kind,v_id);
  v_candidate:=exists(select 1 from wantiss_discovery_private.candidates t where t.feature='goodies' and t.kind=p_kind and t.source_id=v_id::text);
  if v_state.reason is not null then
   if v_candidate then perform wantiss_discovery_private.withdraw_goodies_ref(p_kind,v_id);v_drop:=v_drop+1;end if;
  elsif v_work.token is null then
   -- If another writer creates the ref between our read and insert, leave its
   -- generation/lease intact. Never steal a newly created claim.
   insert into wantiss_discovery_private.ref_work(feature,kind,source_id) values('goodies',p_kind,v_id::text) on conflict(feature,kind,source_id) do nothing;
   get diagnostics v_inserted=row_count;v_queue:=v_queue+v_inserted;
  elsif not v_work.dirty and not wantiss_discovery_private.goodies_candidate_is_current(p_kind,v_id) then
   perform wantiss_discovery_private.enqueue_goodies_publication(p_kind,v_id);v_queue:=v_queue+1;
  end if;
 end loop;
 return query select v_count,v_queue,v_drop,case when v_more then v_last else null end,not v_more;
end$$;

create function wantiss_discovery_private.prune_discovery_cursors(p_limit integer)
returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if p_limit is null or p_limit not between 1 and 500 then raise exception 'Invalid prune bounds' using errcode='22023';end if;
 delete from wantiss_discovery_private.feed_cursors t where t.token in (select x.token from wantiss_discovery_private.feed_cursors x where x.expires_at<=pg_catalog.now() order by x.expires_at,x.token limit p_limit for update skip locked);
 get diagnostics n=row_count;return n;
end$$;
-- Aggregate operational status only; no PII, raw source IDs or private notes.
create function wantiss_discovery_private.discovery_health()
returns jsonb language sql stable security invoker set search_path='' as $$
 select pg_catalog.jsonb_build_object('enabledAdapters',(select count(*) from wantiss_discovery_private.source_adapters where enabled),'candidates',(select count(*) from wantiss_discovery_private.candidates),'dirtyRefs',(select count(*) from wantiss_discovery_private.ref_work where dirty),'dirtyScopes',(select count(*) from wantiss_discovery_private.scope_work where dirty),'expiredRefLeases',(select count(*) from wantiss_discovery_private.ref_work where lease_until<=pg_catalog.now()),'expiredScopeLeases',(select count(*) from wantiss_discovery_private.scope_work where lease_until<=pg_catalog.now()),'oldestDirtyAt',(select min(requested_at) from wantiss_discovery_private.ref_work where dirty),'expiredCursors',(select count(*) from wantiss_discovery_private.feed_cursors where expires_at<=pg_catalog.now()))
$$;

-- 5.17: all internals remain private; only the two auth-checked narrow
-- gateways are granted. No direct private discovery table/function access.
revoke all on all functions in schema wantiss_discovery_private from public,anon,authenticated,service_role;
do $$declare role_name text;r record;begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
  if pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','USAGE') or pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','CREATE') then raise exception 'Discovery schema exposed';end if;
  for r in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' loop
   if pg_catalog.has_function_privilege(role_name,r.oid,'EXECUTE') then raise exception 'Discovery function exposed';end if;
  end loop;
  for r in select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r' loop
   if pg_catalog.has_table_privilege(role_name,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or pg_catalog.has_any_column_privilege(role_name,r.oid,'SELECT,INSERT,UPDATE,REFERENCES') then raise exception 'Discovery table exposed';end if;
  end loop;
 end loop;
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.feature_release_current) then raise exception 'Discovery must remain gated';end if;
end$$;
