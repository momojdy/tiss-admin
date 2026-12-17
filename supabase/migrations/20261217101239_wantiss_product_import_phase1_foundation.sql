-- Wantiss Product Import Phase 1. Additive only; no provider, payment or publication calls.
-- This schema is intentionally not exposed in PostgREST. All decisions remain server-owned.
create schema wantiss_import_private;
revoke all on schema wantiss_import_private from public, anon, authenticated, service_role;

create table wantiss_import_private.settings (
  singleton boolean primary key default true check (singleton),
  applications_enabled boolean not null default false,
  imports_enabled boolean not null default false,
  taobao_enabled boolean not null default false,
  "1688_enabled" boolean not null default false,
  max_operation_cost_microusd bigint not null default 0 check (max_operation_cost_microusd between 0 and 1000000000),
  updated_at timestamptz not null default now()
);
insert into wantiss_import_private.settings default values;

create table wantiss_import_private.access_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  requested_by uuid references auth.users(id) on delete set null,
  request_key uuid not null,
  platforms text[] not null check (cardinality(platforms) between 1 and 2 and platforms <@ array['taobao','1688']::text[] and array_position(platforms,null) is null),
  purpose text not null check (length(btrim(purpose)) between 10 and 2000),
  estimated_monthly_imports integer not null check (estimated_monthly_imports between 1 and 100000),
  rights_acknowledged boolean not null check (rights_acknowledged),
  status text not null default 'submitted' check (status in ('submitted','needs_info','approved','rejected')),
  decision_by uuid references auth.users(id) on delete set null,
  decision_at timestamptz,
  decision_reason text check (length(btrim(decision_reason)) between 3 and 500),
  created_at timestamptz not null default now(),
  unique(business_id, request_key),
  unique(business_id,id),
  check ((status='submitted' and decision_at is null and decision_reason is null) or
         (status<>'submitted' and decision_at is not null and decision_reason is not null))
);
create unique index import_one_pending_request on wantiss_import_private.access_requests(business_id) where status='submitted';
create index import_review_queue on wantiss_import_private.access_requests(status,created_at,id);
create index import_requests_business_history on wantiss_import_private.access_requests(business_id,created_at desc);
create index import_request_actor_idx on wantiss_import_private.access_requests(requested_by);
create index import_request_reviewer_idx on wantiss_import_private.access_requests(decision_by);

create table wantiss_import_private.access (
  business_id uuid primary key references public.businesses(id),
  request_id uuid not null unique,
  status text not null check (status in ('approved','suspended','revoked')),
  platforms text[] not null check (cardinality(platforms) between 1 and 2 and platforms <@ array['taobao','1688']::text[] and array_position(platforms,null) is null),
  reviewed_by uuid references auth.users(id) on delete set null,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  updated_at timestamptz not null default now(),
  foreign key (business_id,request_id) references wantiss_import_private.access_requests(business_id,id)
);
create index import_access_reviewer_idx on wantiss_import_private.access(reviewed_by);

-- Explicit immutable-by-version terms. No plans, prices, subscriptions or grants are seeded.
create table wantiss_import_private.plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null check (plan_code ~ '^[a-z][a-z0-9_]{1,49}$'),
  version integer not null check (version > 0),
  display_name text not null check (length(btrim(display_name)) between 1 and 100),
  price_minor bigint not null check (price_minor >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  interval_months integer not null check (interval_months in (1,12)),
  import_limit bigint not null check (import_limit between 0 and 1000000),
  refresh_limit bigint not null check (refresh_limit between 0 and 1000000),
  upload_limit bigint not null check (upload_limit between 0 and 1000000),
  upload_bytes_limit bigint not null check (upload_bytes_limit between 0 and 1000000000000),
  attempt_limit bigint not null check (attempt_limit between 0 and 1000000),
  concurrency_limit integer not null check (concurrency_limit between 1 and 100),
  max_skus integer not null check (max_skus between 1 and 10000),
  max_assets integer not null check (max_assets between 1 and 10000),
  available boolean not null default false,
  created_at timestamptz not null default now(),
  unique (plan_code,version)
);

create function wantiss_import_private.immutable_plan_terms() returns trigger
language plpgsql set search_path='' as $$
begin
  if (to_jsonb(old)-'available') is distinct from (to_jsonb(new)-'available') then
    raise exception 'IMPORT_PLAN_VERSION_IMMUTABLE' using errcode='23514';
  end if;
  return new;
end $$;
create trigger import_plan_immutable before update on wantiss_import_private.plan_versions
for each row execute function wantiss_import_private.immutable_plan_terms();

create table wantiss_import_private.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references wantiss_import_private.access(business_id),
  plan_version_id uuid not null references wantiss_import_private.plan_versions(id),
  payer_user_id uuid references auth.users(id) on delete set null,
  provider text not null check (provider in ('stripe','apple','google')),
  provider_subscription_ref text not null check (length(provider_subscription_ref) between 1 and 255),
  state text not null check (state in ('pending','active','past_due','cancelled','expired','revoked')),
  verified_at timestamptz,
  period_start timestamptz not null,
  period_end timestamptz not null check (period_end>period_start),
  created_at timestamptz not null default now(),
  unique(provider,provider_subscription_ref),
  unique(business_id,id),
  check (state<>'active' or verified_at is not null)
);
create unique index import_one_active_subscription on wantiss_import_private.subscriptions(business_id) where state='active';
create index import_subscription_plan_idx on wantiss_import_private.subscriptions(plan_version_id);
create index import_subscription_payer_idx on wantiss_import_private.subscriptions(payer_user_id);

-- Limits are snapshotted for a specific business and bounded period; paid periods require
-- a verified active subscription at admission, not merely an approved application.
create table wantiss_import_private.quota_periods (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references wantiss_import_private.access(business_id),
  subscription_id uuid,
  source text not null check (source in ('trial','subscription')),
  grant_key uuid not null,
  grant_reason text not null check (length(btrim(grant_reason)) between 3 and 500),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at),
  revoked_at timestamptz,
  import_limit bigint not null check (import_limit between 0 and 1000000),
  refresh_limit bigint not null check (refresh_limit between 0 and 1000000),
  upload_limit bigint not null check (upload_limit between 0 and 1000000),
  bytes_limit bigint not null check (bytes_limit between 0 and 1000000000000),
  attempt_limit bigint not null check (attempt_limit between 0 and 1000000),
  concurrency_limit integer not null check (concurrency_limit between 1 and 100),
  import_reserved bigint not null default 0 check (import_reserved>=0),
  import_used bigint not null default 0 check (import_used>=0),
  refresh_reserved bigint not null default 0 check (refresh_reserved>=0),
  refresh_used bigint not null default 0 check (refresh_used>=0),
  upload_reserved bigint not null default 0 check (upload_reserved>=0),
  upload_used bigint not null default 0 check (upload_used>=0),
  bytes_reserved bigint not null default 0 check (bytes_reserved>=0),
  bytes_used bigint not null default 0 check (bytes_used>=0),
  attempt_used bigint not null default 0 check (attempt_used>=0),
  created_at timestamptz not null default now(),
  unique(business_id,grant_key),
  unique(business_id,id),
  foreign key(business_id,subscription_id) references wantiss_import_private.subscriptions(business_id,id),
  check ((source='trial')=(subscription_id is null)),
  check (import_reserved+import_used<=import_limit and refresh_reserved+refresh_used<=refresh_limit
     and upload_reserved+upload_used<=upload_limit and bytes_reserved+bytes_used<=bytes_limit
     and attempt_used<=attempt_limit)
);
create index import_quota_business_period on wantiss_import_private.quota_periods(business_id,starts_at,ends_at);
create index import_quota_subscription_idx on wantiss_import_private.quota_periods(business_id,subscription_id);
-- Serialize grant creation by approval row; overlapping non-revoked grants are forbidden.
create function wantiss_import_private.validate_quota_period() returns trigger
language plpgsql set search_path='' as $$
begin
  perform 1 from wantiss_import_private.access a where a.business_id=new.business_id for update;
  if exists(select 1 from wantiss_import_private.quota_periods q where q.business_id=new.business_id
    and q.id<>new.id and q.revoked_at is null and new.revoked_at is null
    and tstzrange(q.starts_at,q.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')) then
    raise exception 'IMPORT_OVERLAPPING_PERIOD' using errcode='23514';
  end if;
  return new;
end $$;
create trigger import_quota_no_overlap before insert or update of business_id,starts_at,ends_at,revoked_at
on wantiss_import_private.quota_periods for each row execute function wantiss_import_private.validate_quota_period();

-- USD millionths avoid cent rounding for sub-cent extraction fees.
-- Both UTC day and UTC month budgets must exist and permit admission.
create table wantiss_import_private.provider_budgets (
  kind text not null check (kind in ('day','month')),
  period_start date not null,
  cap_microusd bigint not null check (cap_microusd between 0 and 1000000000000),
  founder_reserve_microusd bigint not null default 0 check(founder_reserve_microusd>=0 and founder_reserve_microusd<=cap_microusd),
  reserved_microusd bigint not null default 0 check (reserved_microusd>=0),
  spent_microusd bigint not null default 0 check (spent_microusd>=0),
  primary key(kind,period_start),
  check (kind='day' or extract(day from period_start)=1)
);

create table wantiss_import_private.reservations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  quota_period_id uuid not null,
  operation_key uuid not null,
  requested_by uuid references auth.users(id) on delete set null,
  platform text not null check (platform in ('taobao','1688')),
  source_product_id text not null check (source_product_id ~ '^[0-9]{1,32}$'),
  metric text not null check (metric in ('import','refresh','upload')),
  units bigint not null check (units between 1 and 10000),
  upload_bytes bigint not null check (upload_bytes between 0 and 1000000000000),
  cost_cap_microusd bigint not null check (cost_cap_microusd between 0 and 1000000000),
  budget_day date not null,
  budget_month date not null,
  state text not null default 'reserved' check (state in ('reserved','committed','released')),
  committed_units bigint check (committed_units between 0 and units),
  committed_bytes bigint check (committed_bytes between 0 and upload_bytes),
  actual_cost_microusd bigint check (actual_cost_microusd between 0 and 1000000000000),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique(business_id,operation_key),
  foreign key(business_id,quota_period_id) references wantiss_import_private.quota_periods(business_id,id),
  check ((metric='upload' and upload_bytes>0 and cost_cap_microusd=0) or
    (metric in ('import','refresh') and units=1 and upload_bytes=0)),
  check ((state='reserved' and committed_units is null and committed_bytes is null and actual_cost_microusd is null and settled_at is null)
      or (state='committed' and committed_units>0 and committed_units is not null and committed_bytes is not null and actual_cost_microusd is not null and settled_at is not null)
      or (state='released' and committed_units is not null and committed_units=0 and committed_bytes is not null and committed_bytes=0 and actual_cost_microusd is not null and settled_at is not null))
);
create index import_reservation_active on wantiss_import_private.reservations(business_id,created_at) where state='reserved';
create index import_reservation_quota on wantiss_import_private.reservations(business_id,quota_period_id);
create index import_reservation_actor on wantiss_import_private.reservations(requested_by);

-- Append-only operation accounting, not a second monetary ledger.
create table wantiss_import_private.quota_events (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references wantiss_import_private.reservations(id),
  event text not null check (event in ('reserve','commit','release')),
  units bigint not null check (units>=0),
  upload_bytes bigint not null check (upload_bytes>=0),
  provider_cost_microusd bigint not null check (provider_cost_microusd>=0),
  created_at timestamptz not null default now(),
  unique(reservation_id,event)
);
create unique index import_quota_event_terminal on wantiss_import_private.quota_events(reservation_id) where event in ('commit','release');

-- All tables deny client access, even if this schema is accidentally exposed later.
-- Owner-only internal functions; no table grants to service_role either.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname='wantiss_import_private' loop
    execute format('alter table wantiss_import_private.%I enable row level security',t.tablename);
  end loop;
end $$;
revoke all on all tables in schema wantiss_import_private from public,anon,authenticated,service_role;
revoke all on all sequences in schema wantiss_import_private from public,anon,authenticated,service_role;
alter default privileges in schema wantiss_import_private revoke all on tables from public,anon,authenticated,service_role;
alter default privileges in schema wantiss_import_private revoke execute on functions from public,anon,authenticated,service_role;

-- Scope matches importer/business-wide restrictions, not unrelated single-feature restrictions.
create function wantiss_import_private.account_allowed(p_user uuid) returns boolean
language sql stable set search_path='' as $$
  select p_user is not null and exists(select 1 from auth.users u where u.id=p_user)
    and not exists(select 1 from public.wantiss_admin_account_restrictions r
      where r.target_user_id=p_user and r.status='active' and r.starts_at<=now()
        and (r.ends_at is null or r.ends_at>now())
        and lower(r.scope) in ('all','business','businessspace','business space','merchant','productimport','product import','importer'))
$$;
create function wantiss_import_private.member_allowed(p_business uuid,p_user uuid,p_owner_only boolean) returns boolean
language sql stable set search_path='' as $$
  select wantiss_import_private.account_allowed(p_user)
    and exists(select 1 from public.businesses b join public.business_members m on m.business_id=b.id
      where b.id=p_business and b.verification='verified' and m.user_id=p_user
        and (m.role='owner' or (not p_owner_only and m.role='admin')))
    and exists(select 1 from public.business_members m where m.business_id=p_business and m.role='owner')
    and not exists(select 1 from public.business_members m where m.business_id=p_business and m.role='owner'
      and not wantiss_import_private.account_allowed(m.user_id))
$$;

-- Merchant capability/status: scoped to verified owner/admin; no supplier or finance internals.
create function public.wantiss_import_get_access(p_business_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a wantiss_import_private.access%rowtype; r wantiss_import_private.access_requests%rowtype;
  s wantiss_import_private.settings%rowtype; q wantiss_import_private.quota_periods%rowtype; eligible boolean;
begin
  if not wantiss_import_private.member_allowed(p_business_id,auth.uid(),false) then
    raise exception 'IMPORT_NOT_AUTHORIZED' using errcode='42501';
  end if;
  select * into s from wantiss_import_private.settings where singleton;
  select * into a from wantiss_import_private.access where business_id=p_business_id;
  select * into r from wantiss_import_private.access_requests where business_id=p_business_id order by created_at desc,id desc limit 1;
  select * into q from wantiss_import_private.quota_periods x where x.business_id=p_business_id and x.revoked_at is null
    and x.starts_at<=now() and x.ends_at>now() and (x.source='trial' or exists(
      select 1 from wantiss_import_private.subscriptions sub where sub.id=x.subscription_id and sub.state='active'
        and sub.verified_at is not null and sub.period_start<=now() and sub.period_end>now()
        and x.starts_at>=sub.period_start and x.ends_at<=sub.period_end));
  eligible:=coalesce(a.status='approved' and q.id is not null and s.imports_enabled and (('taobao'=any(a.platforms) and s.taobao_enabled) or ('1688'=any(a.platforms) and s."1688_enabled")),false);
  return jsonb_build_object('applications_enabled',s.applications_enabled,'imports_enabled',s.imports_enabled,
    'access_status',coalesce(a.status,'not_approved'),'platforms',coalesce(a.platforms,array[]::text[]),
    'request_id',r.id,'request_status',coalesce(r.status,'not_requested'),'decision_reason',r.decision_reason,
    'entitlement_active',coalesce(a.status='approved' and q.id is not null,false),
    'capability_enabled',eligible,'quota',case when q.id is null then null else jsonb_build_object(
      'period_end',q.ends_at,'source',q.source,'imports_remaining',q.import_limit-q.import_used-q.import_reserved,
      'refreshes_remaining',q.refresh_limit-q.refresh_used-q.refresh_reserved,
      'uploads_remaining',q.upload_limit-q.upload_used-q.upload_reserved,
      'bytes_remaining',q.bytes_limit-q.bytes_used-q.bytes_reserved,
      'attempts_remaining',q.attempt_limit-q.attempt_used) end);
end $$;

create function public.wantiss_import_submit_request(p_business_id uuid,p_request_key uuid,p_platforms text[],
  p_purpose text,p_estimated_monthly_imports integer,p_rights_acknowledged boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare existing wantiss_import_private.access_requests%rowtype; result_id uuid; v_platforms text[];
begin
  if not wantiss_import_private.member_allowed(p_business_id,auth.uid(),true) then raise exception 'IMPORT_OWNER_REQUIRED' using errcode='42501'; end if;
  if not exists(select 1 from wantiss_import_private.settings where singleton and applications_enabled) then raise exception 'IMPORT_APPLICATIONS_DISABLED' using errcode='55000'; end if;
  if p_request_key is null or p_platforms is null or cardinality(p_platforms) not between 1 and 2
    or array_position(p_platforms,null) is not null or not p_platforms <@ array['taobao','1688']::text[]
    or p_purpose is null or length(btrim(p_purpose)) not between 10 and 2000
    or p_estimated_monthly_imports is null or p_estimated_monthly_imports not between 1 and 100000
    or p_rights_acknowledged is distinct from true then raise exception 'IMPORT_INVALID_APPLICATION' using errcode='22023'; end if;
  select array_agg(distinct x order by x) into v_platforms from unnest(p_platforms) as x;
  perform 1 from public.businesses where id=p_business_id for update;
  select * into existing from wantiss_import_private.access_requests where business_id=p_business_id and request_key=p_request_key;
  if found then
    if existing.requested_by is distinct from auth.uid() or existing.platforms<>v_platforms or existing.purpose<>btrim(p_purpose)
      or existing.estimated_monthly_imports<>p_estimated_monthly_imports then raise exception 'IMPORT_IDEMPOTENCY_CONFLICT' using errcode='22023'; end if;
    return existing.id;
  end if;
  if exists(select 1 from wantiss_import_private.access where business_id=p_business_id) then raise exception 'IMPORT_ALREADY_REVIEWED' using errcode='55000'; end if;
  if exists(select 1 from wantiss_import_private.access_requests where business_id=p_business_id and status='submitted') then raise exception 'IMPORT_APPLICATION_PENDING' using errcode='55000'; end if;
  insert into wantiss_import_private.access_requests(business_id,requested_by,request_key,platforms,purpose,estimated_monthly_imports,rights_acknowledged)
    values(p_business_id,auth.uid(),p_request_key,v_platforms,btrim(p_purpose),p_estimated_monthly_imports,true) returning id into result_id;
  return result_id;
end $$;

-- Separate Tiss Admin permission; never approve one's own merchant business.
create function public.wantiss_import_review_request(p_request_id uuid,p_decision text,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare r wantiss_import_private.access_requests%rowtype; b uuid;
begin
  if not wantiss_import_private.account_allowed(auth.uid()) or not public.wantiss_has_permission('importer.access.review','manage')
    then raise exception 'IMPORT_REVIEW_PERMISSION_REQUIRED' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','needs_info','rejected') or p_reason is null
    or length(btrim(p_reason)) not between 3 and 500 then raise exception 'IMPORT_INVALID_DECISION' using errcode='22023'; end if;
  select business_id into b from wantiss_import_private.access_requests where id=p_request_id;
  if not found then raise exception 'IMPORT_REQUEST_NOT_FOUND' using errcode='P0002'; end if;
  perform 1 from public.businesses where id=b for update;
  select * into r from wantiss_import_private.access_requests where id=p_request_id for update;
  if exists(select 1 from public.business_members where business_id=b and user_id=auth.uid())
    then raise exception 'IMPORT_SELF_REVIEW_FORBIDDEN' using errcode='42501'; end if;
  if r.status=p_decision and r.decision_by=auth.uid() and r.decision_reason=btrim(p_reason) then return r.id; end if;
  if r.status<>'submitted' then raise exception 'IMPORT_REQUEST_ALREADY_DECIDED' using errcode='55000'; end if;
  if p_decision='approved' and not wantiss_import_private.member_allowed(b,r.requested_by,true) then
    raise exception 'IMPORT_BUSINESS_NOT_ELIGIBLE' using errcode='55000'; end if;
  update wantiss_import_private.access_requests set status=p_decision,decision_by=auth.uid(),decision_at=now(),decision_reason=btrim(p_reason) where id=r.id;
  if p_decision='approved' then
    insert into wantiss_import_private.access(business_id,request_id,status,platforms,reviewed_by,reason)
      values(b,r.id,'approved',r.platforms,auth.uid(),btrim(p_reason));
  end if;
  insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
    values(auth.uid(),'product_import_request_reviewed','product_import_request',r.id::text,btrim(p_reason),
      jsonb_build_object('status',r.status),jsonb_build_object('status',p_decision,'business_id',b));
  return r.id;
end $$;

create function public.wantiss_import_set_access(p_business_id uuid,p_status text,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare a wantiss_import_private.access%rowtype;
begin
  if not wantiss_import_private.account_allowed(auth.uid()) or not public.wantiss_has_permission('importer.access.review','manage')
    or exists(select 1 from public.business_members where business_id=p_business_id and user_id=auth.uid())
    then raise exception 'IMPORT_REVIEW_PERMISSION_REQUIRED' using errcode='42501'; end if;
  if p_status is null or p_status not in ('approved','suspended','revoked') or p_reason is null
    or length(btrim(p_reason)) not between 3 and 500 then raise exception 'IMPORT_INVALID_DECISION' using errcode='22023'; end if;
  select * into a from wantiss_import_private.access where business_id=p_business_id for update;
  if not found then raise exception 'IMPORT_APPROVAL_REQUIRED' using errcode='55000'; end if;
  if a.status=p_status then return; end if;
  if a.status='revoked' then raise exception 'IMPORT_REVOCATION_FINAL' using errcode='55000'; end if;
  if p_status='approved' and not exists(select 1 from public.businesses where id=p_business_id and verification='verified') then
    raise exception 'IMPORT_BUSINESS_NOT_ELIGIBLE' using errcode='55000'; end if;
  update wantiss_import_private.access set status=p_status,reviewed_by=auth.uid(),reason=btrim(p_reason),updated_at=now() where business_id=p_business_id;
  insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
    values(auth.uid(),'product_import_access_changed','product_import_access',p_business_id::text,btrim(p_reason),
      jsonb_build_object('status',a.status),jsonb_build_object('status',p_status));
end $$;

-- Server-only reservation contract (not a vendor RPC). Future worker must supply the verified
-- requesting identity and canonical product ID. Lock order: settings -> access -> quota -> reservation -> budgets.
-- The singleton serializes short accounting transactions; no external request inside this transaction.
create function wantiss_import_private.reserve(p_business uuid,p_actor uuid,p_operation uuid,p_platform text,
  p_product_id text,p_metric text,p_units bigint,p_bytes bigint,p_cost_cap bigint) returns uuid
language plpgsql set search_path='' as $$
declare s wantiss_import_private.settings%rowtype; a wantiss_import_private.access%rowtype;
  q wantiss_import_private.quota_periods%rowtype; r wantiss_import_private.reservations%rowtype;
  d date:=(now() at time zone 'UTC')::date; m date:=date_trunc('month',now() at time zone 'UTC')::date;
  result_id uuid; budget_count integer;
begin
  if p_operation is null or p_platform is null or p_platform not in ('taobao','1688')
    or p_product_id is null or p_product_id !~ '^[0-9]{1,32}$' or p_metric is null or p_metric not in ('import','refresh','upload')
    or p_units is null or p_units not between 1 and 10000 or p_bytes is null or p_bytes not between 0 and 1000000000000
    or p_cost_cap is null or p_cost_cap not between 0 and 1000000000
    or (p_metric='upload' and (p_bytes=0 or p_cost_cap<>0))
    or (p_metric<>'upload' and (p_units<>1 or p_bytes<>0))
    then raise exception 'IMPORT_INVALID_RESERVATION' using errcode='22023'; end if;
  select * into s from wantiss_import_private.settings where singleton for update;
  select * into a from wantiss_import_private.access where business_id=p_business for update;
  if not wantiss_import_private.member_allowed(p_business,p_actor,false) or a.status is distinct from 'approved'
    or not coalesce(p_platform=any(a.platforms),false) then raise exception 'IMPORT_APPROVAL_REQUIRED' using errcode='42501'; end if;
  if not s.imports_enabled or (p_platform='taobao' and not s.taobao_enabled) or (p_platform='1688' and not s."1688_enabled")
    then raise exception 'IMPORT_DISABLED' using errcode='55000'; end if;
  select * into r from wantiss_import_private.reservations where business_id=p_business and operation_key=p_operation;
  if found then
    if r.requested_by is distinct from p_actor or r.platform<>p_platform or r.source_product_id<>p_product_id
      or r.metric<>p_metric or r.units<>p_units or r.upload_bytes<>p_bytes or r.cost_cap_microusd<>p_cost_cap
      then raise exception 'IMPORT_IDEMPOTENCY_CONFLICT' using errcode='22023'; end if;
    return r.id;
  end if;
  select * into q from wantiss_import_private.quota_periods x where x.business_id=p_business and x.revoked_at is null
    and x.starts_at<=now() and x.ends_at>now() and (x.source='trial' or exists(
      select 1 from wantiss_import_private.subscriptions sub where sub.id=x.subscription_id and sub.state='active'
        and sub.verified_at is not null and sub.period_start<=now() and sub.period_end>now()
        and x.starts_at>=sub.period_start and x.ends_at<=sub.period_end)) for update;
  if not found then raise exception 'IMPORT_ENTITLEMENT_REQUIRED' using errcode='55000'; end if;
  if (select count(*) from wantiss_import_private.reservations where business_id=p_business and state='reserved')>=q.concurrency_limit
    then raise exception 'IMPORT_CONCURRENCY_LIMIT' using errcode='55000'; end if;
  if (p_metric='import' and q.import_used+q.import_reserved+p_units>q.import_limit)
    or (p_metric='refresh' and q.refresh_used+q.refresh_reserved+p_units>q.refresh_limit)
    or (p_metric='upload' and (q.upload_used+q.upload_reserved+p_units>q.upload_limit or q.bytes_used+q.bytes_reserved+p_bytes>q.bytes_limit))
    or q.attempt_used>=q.attempt_limit then raise exception 'IMPORT_QUOTA_EXHAUSTED' using errcode='55000'; end if;
  if p_cost_cap>s.max_operation_cost_microusd then raise exception 'IMPORT_COST_CAP' using errcode='55000'; end if;
  -- Even cache hits require a configured global budget; no missing-row/unlimited fallback.
  perform 1 from wantiss_import_private.provider_budgets where (kind='day' and period_start=d) or (kind='month' and period_start=m) order by kind,period_start for update;
  select count(*) into budget_count from wantiss_import_private.provider_budgets
    where ((kind='day' and period_start=d) or (kind='month' and period_start=m))
      and spent_microusd+reserved_microusd+p_cost_cap<=cap_microusd-founder_reserve_microusd;
  if budget_count<>2 then raise exception 'IMPORT_BUDGET_EXHAUSTED' using errcode='55000'; end if;
  update wantiss_import_private.provider_budgets set reserved_microusd=reserved_microusd+p_cost_cap
    where (kind='day' and period_start=d) or (kind='month' and period_start=m);
  update wantiss_import_private.quota_periods set
    import_reserved=import_reserved+case when p_metric='import' then p_units else 0 end,
    refresh_reserved=refresh_reserved+case when p_metric='refresh' then p_units else 0 end,
    upload_reserved=upload_reserved+case when p_metric='upload' then p_units else 0 end,
    bytes_reserved=bytes_reserved+p_bytes, attempt_used=attempt_used+1 where id=q.id;
  insert into wantiss_import_private.reservations(business_id,quota_period_id,operation_key,requested_by,platform,source_product_id,
    metric,units,upload_bytes,cost_cap_microusd,budget_day,budget_month)
    values(p_business,q.id,p_operation,p_actor,p_platform,p_product_id,p_metric,p_units,p_bytes,p_cost_cap,d,m) returning id into result_id;
  insert into wantiss_import_private.quota_events(reservation_id,event,units,upload_bytes,provider_cost_microusd)
    values(result_id,'reserve',p_units,p_bytes,p_cost_cap);
  return result_id;
end $$;

-- Only finalize known costs; uncertain external dispatch leaves its reservation intact until reconciliation.
-- Failed imports release successful-import quota, but attempts and actual provider costs remain accounted for.
-- Above-cap actual charge is recorded and disables further operations, rather than concealing spend.
create function wantiss_import_private.settle(p_reservation uuid,p_success_units bigint,p_success_bytes bigint,p_actual_cost bigint) returns text
language plpgsql set search_path='' as $$
declare r wantiss_import_private.reservations%rowtype; q wantiss_import_private.quota_periods%rowtype; final_state text; updated_count integer;
begin
  if p_success_units is null or p_success_bytes is null or p_actual_cost is null or p_success_units<0 or p_success_bytes<0
    or p_actual_cost not between 0 and 1000000000000 or (p_success_units=0 and p_success_bytes<>0)
    then raise exception 'IMPORT_INVALID_SETTLEMENT' using errcode='22023'; end if;
  perform 1 from wantiss_import_private.settings where singleton for update;
  select * into r from wantiss_import_private.reservations where id=p_reservation;
  if not found then raise exception 'IMPORT_RESERVATION_NOT_FOUND' using errcode='P0002'; end if;
  perform 1 from wantiss_import_private.access where business_id=r.business_id for update;
  select * into q from wantiss_import_private.quota_periods where id=r.quota_period_id for update;
  select * into r from wantiss_import_private.reservations where id=p_reservation for update;
  if r.state<>'reserved' then
    if r.committed_units=p_success_units and r.committed_bytes=p_success_bytes and r.actual_cost_microusd=p_actual_cost then return r.state; end if;
    raise exception 'IMPORT_SETTLEMENT_CONFLICT' using errcode='22023';
  end if;
  if p_success_units>r.units or p_success_bytes>r.upload_bytes or (r.metric='upload' and p_success_units>0 and p_success_bytes=0)
    then raise exception 'IMPORT_SETTLEMENT_EXCEEDS_RESERVATION' using errcode='22023'; end if;
  if p_success_units>0 and (not wantiss_import_private.member_allowed(r.business_id,r.requested_by,false)
    or not exists(select 1 from wantiss_import_private.access a where a.business_id=r.business_id and a.status='approved' and r.platform=any(a.platforms))
    or q.revoked_at is not null or q.ends_at<=now() or not exists(select 1 from wantiss_import_private.settings s where s.singleton and s.imports_enabled and ((r.platform='taobao' and s.taobao_enabled) or (r.platform='1688' and s."1688_enabled"))) or (q.source='subscription' and not exists(select 1 from wantiss_import_private.subscriptions sub
      where sub.id=q.subscription_id and sub.state='active' and sub.verified_at is not null and sub.period_start<=now() and sub.period_end>now() and q.starts_at>=sub.period_start and q.ends_at<=sub.period_end)))
    then raise exception 'IMPORT_COMPLETION_NOT_AUTHORIZED' using errcode='42501'; end if;
  final_state:=case when p_success_units>0 then 'committed' else 'released' end;
  update wantiss_import_private.provider_budgets set reserved_microusd=reserved_microusd-r.cost_cap_microusd,spent_microusd=spent_microusd+p_actual_cost
    where (kind='day' and period_start=r.budget_day) or (kind='month' and period_start=r.budget_month);
  get diagnostics updated_count=row_count;
  if updated_count<>2 then raise exception 'IMPORT_BUDGET_RECONCILIATION_REQUIRED' using errcode='55000'; end if;
  update wantiss_import_private.quota_periods set
    import_reserved=import_reserved-case when r.metric='import' then r.units else 0 end,
    import_used=import_used+case when r.metric='import' then p_success_units else 0 end,
    refresh_reserved=refresh_reserved-case when r.metric='refresh' then r.units else 0 end,
    refresh_used=refresh_used+case when r.metric='refresh' then p_success_units else 0 end,
    upload_reserved=upload_reserved-case when r.metric='upload' then r.units else 0 end,
    upload_used=upload_used+case when r.metric='upload' then p_success_units else 0 end,
    bytes_reserved=bytes_reserved-r.upload_bytes,bytes_used=bytes_used+p_success_bytes where id=q.id;
  update wantiss_import_private.reservations set state=final_state,committed_units=p_success_units,committed_bytes=p_success_bytes,
    actual_cost_microusd=p_actual_cost,settled_at=now() where id=r.id;
  insert into wantiss_import_private.quota_events(reservation_id,event,units,upload_bytes,provider_cost_microusd)
    values(r.id,case when final_state='committed' then 'commit' else 'release' end,p_success_units,p_success_bytes,p_actual_cost);
  if p_actual_cost>r.cost_cap_microusd then update wantiss_import_private.settings set imports_enabled=false,updated_at=now() where singleton; end if;
  return final_state;
end $$;

-- No private helper is executable by any API role. Future server-only entry points require separate review.
revoke all on all functions in schema wantiss_import_private from public,anon,authenticated,service_role;
revoke all on function public.wantiss_import_get_access(uuid) from public,anon,authenticated,service_role;
revoke all on function public.wantiss_import_submit_request(uuid,uuid,text[],text,integer,boolean) from public,anon,authenticated,service_role;
revoke all on function public.wantiss_import_review_request(uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function public.wantiss_import_set_access(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.wantiss_import_get_access(uuid) to authenticated;
grant execute on function public.wantiss_import_submit_request(uuid,uuid,text[],text,integer,boolean) to authenticated;
grant execute on function public.wantiss_import_review_request(uuid,text,text) to authenticated;
grant execute on function public.wantiss_import_set_access(uuid,text,text) to authenticated;

-- Abort the installation rather than leave any new object exposed.
do $$
declare t record;
begin
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='wantiss_import_private' and c.relkind='r' and not c.relrowsecurity) then
    raise exception 'Importer private RLS invariant failed';
  end if;
  if has_schema_privilege('anon','wantiss_import_private','USAGE')
     or has_schema_privilege('authenticated','wantiss_import_private','USAGE')
     or has_schema_privilege('service_role','wantiss_import_private','USAGE') then
    raise exception 'Importer private schema privilege invariant failed';
  end if;
  for t in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_import_private' loop
    if has_function_privilege('anon',t.oid,'EXECUTE') or has_function_privilege('authenticated',t.oid,'EXECUTE') or has_function_privilege('service_role',t.oid,'EXECUTE')
      then raise exception 'Importer helper privilege invariant failed'; end if;
  end loop;
  if not exists(select 1 from wantiss_import_private.settings where singleton and not applications_enabled and not imports_enabled
    and not taobao_enabled and not "1688_enabled" and max_operation_cost_microusd=0) then
    raise exception 'Importer must be disabled at installation';
  end if;
end $$;
