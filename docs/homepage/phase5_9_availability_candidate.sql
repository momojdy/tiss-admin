-- Phase 5.9: source-backed Goodies availability. No orders, reservations or release.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception '5.9 requires gated empty index without active claims';end if;
end$$;

-- Same product constraints as current source publication/checkout, not customer
-- authorization, actual cart quantity, price, or a reservation. No low-stock
-- threshold invented. OTC still requires later customer/domain eligibility.
create function wantiss_discovery_private.goodies_stock_eligible(p_review text,p_available boolean,p_stock integer,p_restriction text,p_name text,p_description text)
returns boolean language sql immutable security invoker set search_path='' as $$
 select coalesce(p_review='approved' and p_available and p_stock>0 and p_restriction in ('none','otc')
 and not (pg_catalog.concat_ws(' ',p_name,p_description) ~* '(alcohol|alcool|liquor|rhum|clairin|barbancourt|whisk|vodka|tequila|cognac|brandy|\mbeer|bi[èe]re|\mwine|champagne|cocktail)'),false)
$$;

-- Conservative, bounded proof of a future scheduled-order slot using the
-- actual Goodies hours predicate, merchant timezone/minimum local clock,
-- existing app 5-minute grid and strictly >15-minute lead. Rolling 7-day
-- lookahead is an internal discovery check, not the device's calendar
-- picker or the checkout's 30-day maximum. No slot reservation.
create function wantiss_discovery_private.goodies_future_slot(p_hours jsonb,p_zone text,p_minimum time,p_at timestamptz)
returns timestamptz language plpgsql stable security invoker set search_path='' as $$
declare v_zone text;v_first timestamptz;v_slot timestamptz;
begin
 if p_at is null or not pg_catalog.isfinite(p_at) or p_minimum is null or p_hours is null or pg_catalog.jsonb_typeof(p_hours)<>'object' or p_hours='{}'::jsonb then return null;end if;
 v_zone:=coalesce(nullif(pg_catalog.btrim(p_zone),''),'UTC');
 if not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=v_zone) then return null;end if;
 v_first:=pg_catalog.date_bin(interval '5 minutes',p_at+interval '15 minutes',timestamptz '2000-01-01 00:00:00+00')+interval '5 minutes';
 -- At most 2016 instants, no source writes; short circuit at first valid slot.
 select x.instant into v_slot from pg_catalog.generate_series(v_first,p_at+interval '168 hours',interval '5 minutes') x(instant)
 where (x.instant at time zone v_zone)::time>=p_minimum
 and public.goodies_hours_allow_order(p_hours,v_zone,x.instant)
 limit 1;
 return v_slot;
end$$;

-- Internal source availability snapshot; explicit p_at permits reproducible
-- tests, production guards pass server now() only. This is not a public RPC.
-- Merchant discovery needs at least one actual orderable standard product,
-- consistent with vendor publication authority. Do not invent builder inventory.
create function wantiss_discovery_private.goodies_availability_at(p_kind text,p_id uuid,p_at timestamptz)
returns table(eligible boolean,availability text,reason text,observed_at timestamptz,scheduled_slot timestamptz)
language plpgsql stable security invoker set search_path='' as $$
declare v_business uuid;v_stock boolean;v_store public.goodies_store_schedules%rowtype;v_zone text;v_slot timestamptz;
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_at is null or not pg_catalog.isfinite(p_at) then return query select false,null::text,'INVALID_REFERENCE'::text,p_at,null::timestamptz;return;end if;
 if pg_catalog.row_security_active('public.goodies_products'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.goodies_store_schedules'::pg_catalog.regclass) then
  raise exception 'Authoritative inventory and schedule visibility required' using errcode='42501';
 end if;
 if p_kind='product' then
  select p.business_id,wantiss_discovery_private.goodies_stock_eligible(p.review_status,p.is_available,p.stock,p.restriction,p.name,p.description) into v_business,v_stock from public.goodies_products p where p.id=p_id;
  if not found then return query select false,null::text,'SOURCE_MISSING'::text,p_at,null::timestamptz;return;end if;
  if not v_stock then return query select false,null::text,'PRODUCT_UNAVAILABLE'::text,p_at,null::timestamptz;return;end if;
 else
  v_business:=p_id;
  if not exists(select 1 from public.goodies_products p where p.business_id=v_business and wantiss_discovery_private.goodies_stock_eligible(p.review_status,p.is_available,p.stock,p.restriction,p.name,p.description)) then return query select false,null::text,'NO_AVAILABLE_PRODUCTS'::text,p_at,null::timestamptz;return;end if;
 end if;
 select * into v_store from public.goodies_store_schedules s where s.business_id=v_business;
 if not found or v_store.is_live is distinct from true then return query select false,null::text,'STORE_NOT_LIVE'::text,p_at,null::timestamptz;return;end if;
 -- Existing checkout treats an empty mode array as unrestricted; otherwise
 -- at least one supported order type must be present. No delivery coverage claim.
 if coalesce(pg_catalog.cardinality(v_store.delivery_modes),0)>0 and not exists(select 1 from pg_catalog.unnest(v_store.delivery_modes) m(mode) where pg_catalog.lower(m.mode) in ('delivery','pickup')) then
  return query select false,null::text,'NO_SUPPORTED_ORDER_MODE'::text,p_at,null::timestamptz;return;
 end if;
 v_zone:=coalesce(nullif(pg_catalog.btrim(v_store.scheduled_order_timezone),''),'UTC');
 if not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=v_zone) then return query select false,null::text,'INVALID_STORE_TIMEZONE'::text,p_at,null::timestamptz;return;end if;
 if public.goodies_hours_allow_order(v_store.hours,v_zone,p_at) then return query select true,'available'::text,null::text,p_at,null::timestamptz;return;end if;
 if v_store.accept_scheduled_orders then
  v_slot:=wantiss_discovery_private.goodies_future_slot(v_store.hours,v_zone,v_store.scheduled_order_start_time,p_at);
  if v_slot is not null then return query select true,'scheduleRequired'::text,null::text,p_at,v_slot;return;end if;
 end if;
 return query select false,null::text,'NO_CURRENT_OR_SCHEDULED_WINDOW'::text,p_at,null::timestamptz;
end$$;

-- Guarded positive claim/read; source changes already advance existing ref or
-- merchant epoch. Zero stock or temporary closure is not definitive deletion.
-- Evaluate time/stock fresh before ranking and action. Do not cache status in
-- candidates; future retrieval must calculate a safe validity boundary or
-- require live revalidation. Checkout remains the only reservation authority.
create or replace function wantiss_discovery_private.lock_current_goodies_claim(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_business uuid,p_scope uuid,p_revision text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare v_current record;
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null or p_business is null or p_scope is null or p_revision is null or p_revision !~ '^[0-9a-f]{64}$' then return false;end if;
 perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind=p_kind and enabled for share;
 if not found then return false;end if;
 perform 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text and token=p_scope for share;
 if not found then return false;end if;
 perform 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp() for update;
 if not found then return false;end if;
 select * into v_current from wantiss_discovery_private.goodies_ref_revision(p_kind,p_id);
 if not found then return false;end if;
 if exists(select 1 from wantiss_discovery_private.goodies_withdrawal_state(p_kind,p_id) s where s.reason is not null) then return false;end if;
 if not coalesce((select e.eligible from wantiss_discovery_private.goodies_merchant_eligibility(p_business) e),false) then return false;end if;
 if not coalesce((select g.eligible from wantiss_discovery_private.goodies_regional_eligibility(p_business) g),false) then return false;end if;
 if not coalesce((select e.eligible from wantiss_discovery_private.goodies_availability_at(p_kind,p_id,pg_catalog.now()) e),false) then return false;end if;
 return v_current.business_id=p_business and v_current.scope_token=p_scope and v_current.source_revision=p_revision
   and exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind=p_kind and source_id=p_id::text and lease_until>pg_catalog.clock_timestamp());
end$$;

create or replace function wantiss_discovery_private.goodies_candidate_is_current(p_kind text,p_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(exists(
   select 1 from wantiss_discovery_private.candidates c
   join wantiss_discovery_private.ref_work w using(feature,kind,source_id)
   join wantiss_discovery_private.source_adapters a using(feature,kind)
   cross join lateral wantiss_discovery_private.goodies_ref_revision(c.kind,c.source_id::uuid) r
   cross join lateral wantiss_discovery_private.goodies_withdrawal_state(c.kind,c.source_id::uuid) s
   where c.feature='goodies' and c.kind=p_kind and c.source_id=p_id::text
     and a.enabled and c.adapter_version=a.adapter_version and not w.dirty and c.ref_token=w.token
     and c.source_revision=r.source_revision and c.merchant_source_id=r.business_id::text and s.reason is null
     and coalesce((select e.eligible from wantiss_discovery_private.goodies_availability_at(c.kind,c.source_id::uuid,pg_catalog.now()) e),false)
     and coalesce((select e.eligible from wantiss_discovery_private.goodies_merchant_eligibility(r.business_id) e),false)
     and exists(select 1 from wantiss_discovery_private.goodies_regional_eligibility(r.business_id) g where g.eligible and exists(select 1 from wantiss_discovery_private.candidate_markets cm where (cm.feature,cm.kind,cm.source_id)=(c.feature,c.kind,c.source_id) and cm.market_id=g.market_id) and not exists(select 1 from wantiss_discovery_private.candidate_markets cm where (cm.feature,cm.kind,cm.source_id)=(c.feature,c.kind,c.source_id) and cm.market_id<>g.market_id))
     and exists(select 1 from wantiss_discovery_private.candidate_scopes d where (d.feature,d.kind,d.source_id)=(c.feature,c.kind,c.source_id)
       and d.scope_type='goodiesMerchant' and d.scope_id=r.business_id::text and d.scope_token=r.scope_token)
     and not exists(select 1 from wantiss_discovery_private.candidate_scopes d left join wantiss_discovery_private.scope_revision x using(scope_type,scope_id)
       where (d.feature,d.kind,d.source_id)=(c.feature,c.kind,c.source_id) and x.token is distinct from d.scope_token)
 ),false)
$$;

create or replace function wantiss_discovery_private.retry_goodies_ref(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_error text,p_delay integer)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null or p_error is null or p_error not in ('SOURCE_ERROR','STALE_SOURCE','SCOPE_CHANGED','INVALID_PROJECTION','WORKER_ERROR','MERCHANT_BLOCKED','REGION_BLOCKED','AVAILABILITY_BLOCKED') or p_delay is null or p_delay not between 1 and 300 then raise exception 'Invalid retry' using errcode='22023';end if;
 update wantiss_discovery_private.ref_work set claim_token=null,lease_until=null,next_attempt_at=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_delay),last_error_code=p_error
 where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp();
 return found;
end$$;

revoke all on all functions in schema wantiss_discovery_private from public,anon,authenticated,service_role;
do $$declare role_name text;r record;begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
   if pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','USAGE') or pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','CREATE') then raise exception 'Discovery schema exposed';end if;
   for r in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' loop
     if pg_catalog.has_function_privilege(role_name,r.oid,'EXECUTE') then raise exception 'Discovery function exposed';end if;
   end loop;
 end loop;
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Discovery must remain gated';end if;
end$$;
