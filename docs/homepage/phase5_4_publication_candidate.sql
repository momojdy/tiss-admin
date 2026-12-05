-- Phase 5.4 candidate migration. Internal publication capture only; no provider enabled.
-- Keep source publication/moderation authority intact. No public RPC, policy or data API grants.
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create schema wantiss_discovery_private;
revoke all on schema wantiss_discovery_private from public, anon, authenticated, service_role;

create table wantiss_discovery_private.source_adapters (
  feature text collate "C" not null check (feature in ('goodies','globiz','prezo','bidz','stayz','habita','rideza','flyz','glowz','services','gatherz','artsLits','konsoliss','sourcingPlus','lutz','dealz','streamz','frenzies','woulib','topup')),
  kind text collate "C" not null check (kind in ('product','merchant','service','property','rental','flight','event','auction','preorder','shippingOffer','voucher','tournament','raffle','media','liveStream','topupOffer','rideOffer')),
  adapter_version integer not null check (adapter_version > 0),
  enabled boolean not null default false,
  primary key (feature,kind)
);
insert into wantiss_discovery_private.source_adapters(feature,kind,adapter_version) values ('goodies','product',1),('goodies','merchant',1);

create table wantiss_discovery_private.ref_work (
  feature text collate "C" not null, kind text collate "C" not null,
  source_id text collate "C" not null check (char_length(source_id) between 1 and 256 and btrim(source_id)=source_id and source_id !~ '[[:cntrl:]]'),
  token uuid not null default gen_random_uuid(),
  dirty boolean not null default true,
  requested_at timestamptz not null default clock_timestamp(),
  next_attempt_at timestamptz not null default clock_timestamp(),
  claim_token uuid, lease_until timestamptz,
  attempts integer not null default 0 check (attempts>=0),
  last_error_code text check (last_error_code is null or last_error_code ~ '^[A-Z0-9_]{1,64}$'),
  completed_at timestamptz,
  primary key (feature,kind,source_id),
  foreign key (feature,kind) references wantiss_discovery_private.source_adapters(feature,kind),
  check ((claim_token is null)=(lease_until is null)),
  check (dirty or (claim_token is null and completed_at is not null))
);
create table wantiss_discovery_private.scope_revision (
  scope_type text collate "C" not null check (scope_type in ('goodiesMerchant','feature','market','policy')),
  scope_id text collate "C" not null check (char_length(scope_id) between 1 and 256 and btrim(scope_id)=scope_id and scope_id !~ '[[:cntrl:]]'),
  token uuid not null default gen_random_uuid(), changed_at timestamptz not null default clock_timestamp(),
  primary key (scope_type,scope_id)
);
create table wantiss_discovery_private.scope_work (
  scope_type text collate "C" not null, scope_id text collate "C" not null,
  token uuid not null, dirty boolean not null default true,
  expansion_cursor text check (expansion_cursor is null or char_length(expansion_cursor)<=4096),
  requested_at timestamptz not null default clock_timestamp(), next_attempt_at timestamptz not null default clock_timestamp(),
  claim_token uuid, lease_until timestamptz,
  attempts integer not null default 0 check(attempts>=0),
  last_error_code text check (last_error_code is null or last_error_code ~ '^[A-Z0-9_]{1,64}$'),
  completed_at timestamptz,
  primary key(scope_type,scope_id),
  foreign key(scope_type,scope_id) references wantiss_discovery_private.scope_revision(scope_type,scope_id),
  check ((claim_token is null)=(lease_until is null)),
  check (dirty or (claim_token is null and completed_at is not null))
);
create table wantiss_discovery_private.candidates (
  feature text collate "C" not null, kind text collate "C" not null, source_id text collate "C" not null,
  ref_token uuid not null, adapter_version integer not null check(adapter_version>0),
  source_revision text not null check(char_length(source_revision) between 1 and 256),
  source_updated_at timestamptz not null, indexed_at timestamptz not null default clock_timestamp(),
  published_at timestamptz,
  search_title text not null check(char_length(btrim(search_title)) between 1 and 512 and char_length(search_title)<=512),
  merchant_source_id text check(merchant_source_id is null or char_length(merchant_source_id) between 1 and 256),
  primary key(feature,kind,source_id),
  foreign key(feature,kind,source_id) references wantiss_discovery_private.ref_work(feature,kind,source_id),
  foreign key(feature,kind) references wantiss_discovery_private.source_adapters(feature,kind)
);
create table wantiss_discovery_private.candidate_markets (
  feature text collate "C" not null, kind text collate "C" not null, source_id text collate "C" not null,
  market_id uuid not null references public.wantiss_shopping_markets(market_id) on delete cascade,
  primary key(feature,kind,source_id,market_id),
  foreign key(feature,kind,source_id) references wantiss_discovery_private.candidates(feature,kind,source_id) on delete cascade
);
create table wantiss_discovery_private.candidate_categories (
  feature text collate "C" not null, kind text collate "C" not null, source_id text collate "C" not null,
  category_id text collate "C" not null check(char_length(category_id) between 1 and 256 and btrim(category_id)=category_id and category_id !~ '[[:cntrl:]]'),
  primary key(feature,kind,source_id,category_id),
  foreign key(feature,kind,source_id) references wantiss_discovery_private.candidates(feature,kind,source_id) on delete cascade
);
create table wantiss_discovery_private.candidate_scopes (
  feature text collate "C" not null, kind text collate "C" not null, source_id text collate "C" not null,
  scope_type text collate "C" not null, scope_id text collate "C" not null, scope_token uuid not null,
  primary key(feature,kind,source_id,scope_type,scope_id),
  foreign key(feature,kind,source_id) references wantiss_discovery_private.candidates(feature,kind,source_id) on delete cascade,
  foreign key(scope_type,scope_id) references wantiss_discovery_private.scope_revision(scope_type,scope_id)
);
alter table wantiss_discovery_private.source_adapters enable row level security;
alter table wantiss_discovery_private.ref_work enable row level security;
alter table wantiss_discovery_private.scope_revision enable row level security;
alter table wantiss_discovery_private.scope_work enable row level security;
alter table wantiss_discovery_private.candidates enable row level security;
alter table wantiss_discovery_private.candidate_markets enable row level security;
alter table wantiss_discovery_private.candidate_categories enable row level security;
alter table wantiss_discovery_private.candidate_scopes enable row level security;

-- These internal invoker functions coalesce identity-only publication notifications.
-- The fresh token is a generation identifier, never a timestamp or permission.
create function wantiss_discovery_private.enqueue_goodies_publication(p_kind text,p_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_kind is null or p_kind not in ('product','merchant') or p_id is null then
    raise exception 'Invalid Goodies publication identity' using errcode='22023';
  end if;
  insert into wantiss_discovery_private.ref_work(feature,kind,source_id)
  values ('goodies',p_kind,p_id::text)
  on conflict(feature,kind,source_id) do update
    set token=pg_catalog.gen_random_uuid(),dirty=true,
        requested_at=pg_catalog.clock_timestamp(),next_attempt_at=pg_catalog.clock_timestamp(),
        claim_token=null,lease_until=null,attempts=0,last_error_code=null,completed_at=null;
end $$;

create function wantiss_discovery_private.enqueue_goodies_merchant_scope(p_business uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_token uuid;
begin
  if p_business is null then raise exception 'Invalid Goodies merchant identity' using errcode='22023';end if;
  insert into wantiss_discovery_private.scope_revision(scope_type,scope_id)
  values ('goodiesMerchant',p_business::text)
  on conflict(scope_type,scope_id) do update set token=pg_catalog.gen_random_uuid(),changed_at=pg_catalog.clock_timestamp()
  returning token into v_token;
  insert into wantiss_discovery_private.scope_work(scope_type,scope_id,token)
  values ('goodiesMerchant',p_business::text,v_token)
  on conflict(scope_type,scope_id) do update
    set token=excluded.token,dirty=true,expansion_cursor=null,
        requested_at=pg_catalog.clock_timestamp(),next_attempt_at=pg_catalog.clock_timestamp(),
        claim_token=null,lease_until=null,attempts=0,last_error_code=null,completed_at=null;
end $$;

-- Trigger-only privilege bridge: authorized source DML has already passed existing
-- grants/RLS and BEFORE guards. No direct EXECUTE for clients. Exact relation/operation
-- check prevents reuse on another table. No caller-supplied ID or privilege decision.
create function wantiss_discovery_private.capture_goodies_product_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_relid<>'public.goodies_products'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op not in ('INSERT','UPDATE') then
    raise exception 'Invalid publication trigger context' using errcode='42501';
  end if;
  if new.review_status='approved' and new.is_available then
    if tg_op='INSERT' then
      perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);
    elsif old.review_status is distinct from 'approved' or not old.is_available or old.id is distinct from new.id then
      perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);
    end if;
  end if;
  return new;
end $$;

create function wantiss_discovery_private.capture_goodies_store_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_relid<>'public.goodies_store_schedules'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op not in ('INSERT','UPDATE') then
    raise exception 'Invalid publication trigger context' using errcode='42501';
  end if;
  if new.is_live then
    if tg_op='INSERT' then
      perform wantiss_discovery_private.enqueue_goodies_merchant_scope(new.business_id);
      perform wantiss_discovery_private.enqueue_goodies_publication('merchant',new.business_id);
    elsif not old.is_live or old.business_id is distinct from new.business_id then
      perform wantiss_discovery_private.enqueue_goodies_merchant_scope(new.business_id);
      perform wantiss_discovery_private.enqueue_goodies_publication('merchant',new.business_id);
    end if;
  end if;
  return new;
end $$;

create function wantiss_discovery_private.capture_goodies_activation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_relid<>'public.business_features'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op not in ('INSERT','UPDATE') then
    raise exception 'Invalid publication trigger context' using errcode='42501';
  end if;
  if new.feature='goodies' and new.status='active' then
    if tg_op='INSERT' then
      perform wantiss_discovery_private.enqueue_goodies_merchant_scope(new.business_id);
    elsif old.feature is distinct from new.feature or old.status is distinct from new.status or old.business_id is distinct from new.business_id then
      perform wantiss_discovery_private.enqueue_goodies_merchant_scope(new.business_id);
    end if;
  end if;
  return new;
end $$;

revoke all on all tables in schema wantiss_discovery_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema wantiss_discovery_private from public, anon, authenticated, service_role;
revoke all on all functions in schema wantiss_discovery_private from public, anon, authenticated, service_role;

-- Acquire locks in fixed installation order, avoid writes to source tables during
-- initial capture. Existing triggers remain installed and enabled.
lock table public.business_features, public.goodies_store_schedules, public.goodies_products in share row exclusive mode;
create trigger zz_wantiss_discovery_goodies_activation
after insert or update on public.business_features for each row
execute function wantiss_discovery_private.capture_goodies_activation();
create trigger zz_wantiss_discovery_goodies_store_publication
after insert or update on public.goodies_store_schedules for each row
execute function wantiss_discovery_private.capture_goodies_store_publication();
create trigger zz_wantiss_discovery_goodies_product_publication
after insert or update on public.goodies_products for each row
execute function wantiss_discovery_private.capture_goodies_product_publication();

-- Bounded initial capture: no source payload or eligibility claim. If unexpectedly
-- larger than observed, abort atomically and design a separate chunked backfill.
do $$
declare r record; v_count integer;
begin
  select count(*) into v_count from (select 1 from public.goodies_products where review_status='approved' and is_available limit 501) x;
  if v_count>500 then raise exception 'Initial product capture requires bounded backfill'; end if;
  select count(*) into v_count from (select 1 from public.goodies_store_schedules where is_live limit 501) x;
  if v_count>500 then raise exception 'Initial store capture requires bounded backfill'; end if;
  select count(*) into v_count from (select 1 from public.business_features where feature='goodies' and status='active' limit 501) x;
  if v_count>500 then raise exception 'Initial activation capture requires bounded backfill'; end if;
  for r in select distinct business_id from (
      select business_id from public.goodies_store_schedules where is_live
      union all select business_id from public.business_features where feature='goodies' and status='active'
    ) x order by business_id loop
    perform wantiss_discovery_private.enqueue_goodies_merchant_scope(r.business_id);
  end loop;
  for r in select business_id from public.goodies_store_schedules where is_live order by business_id loop
    perform wantiss_discovery_private.enqueue_goodies_publication('merchant',r.business_id);
  end loop;
  for r in select id from public.goodies_products where review_status='approved' and is_available order by id loop
    perform wantiss_discovery_private.enqueue_goodies_publication('product',r.id);
  end loop;
end $$;

-- Installation assertion: reject accidental inherited exposure or enabled adapter.
do $$
declare r record; role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','USAGE') or pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','CREATE') then
      raise exception 'Discovery schema exposed to %',role_name;
    end if;
    for r in select c.oid,c.relrowsecurity from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r' loop
      if not r.relrowsecurity or pg_catalog.has_table_privilege(role_name,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then
        raise exception 'Discovery table exposed to %',role_name;
      end if;
    end loop;
    for r in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' loop
      if pg_catalog.has_function_privilege(role_name,r.oid,'EXECUTE') then raise exception 'Discovery function exposed to %',role_name; end if;
    end loop;
  end loop;
  if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then
    raise exception 'Discovery must start gated and empty';
  end if;
end $$;
