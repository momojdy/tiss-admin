-- Phase 5.10: authoritative USD base price, exact minor units, conditional FX
-- and cart promotion verification. No payment, source write or provider release.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception '5.10 requires gated empty index without active claims';end if;
end$$;

-- Goodies currently prices standard products in USD regardless of market.
-- Reject invalid precision, never round an invalid source base into a new price.
create function wantiss_discovery_private.goodies_usd_minor(p_price numeric)
returns text language sql immutable security invoker set search_path='' as $$
 select case when p_price is not null and p_price::text not in ('NaN','Infinity','-Infinity')
 and p_price between 0 and 100000 and p_price=pg_catalog.round(p_price,2)
 then (p_price*100)::bigint::text else null end
$$;

-- No merchant basket price: omit price entirely. A merchant needs an eligible
-- standard product with valid price, not a fabricated minimum or free listing.
create function wantiss_discovery_private.goodies_price_eligible(p_kind text,p_id uuid)
returns boolean language plpgsql stable security invoker set search_path='' as $$
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null then return false;end if;
 if pg_catalog.row_security_active('public.goodies_products'::pg_catalog.regclass) then raise exception 'Authoritative price visibility required' using errcode='42501';end if;
 return exists(select 1 from public.goodies_products p
 where ((p_kind='product' and p.id=p_id) or (p_kind='merchant' and p.business_id=p_id))
 and wantiss_discovery_private.goodies_stock_eligible(p.review_status,p.is_available,p.stock,p.restriction,p.name,p.description)
 and wantiss_discovery_private.goodies_usd_minor(p.price) is not null);
end$$;

-- Reconstruct the contract-compatible source base price in the same fresh
-- snapshot as eligibility. Exact base item price only, not cart total.
-- observedAt is an observation, not a guarantee of price duration. Future
-- retrieval owns validUntil and must revalidate source before ranking/actions.
create function wantiss_discovery_private.goodies_base_price(p_kind text,p_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_minor text;
begin
 if p_kind is distinct from 'product' or p_id is null then return null;end if;
 if not wantiss_discovery_private.goodies_price_eligible(p_kind,p_id) then return null;end if;
 select wantiss_discovery_private.goodies_usd_minor(p.price) into v_minor from public.goodies_products p where p.id=p_id;
 if v_minor is null then return null;end if;
 return pg_catalog.jsonb_build_object('kind',case when v_minor='0' then 'free' else 'exact' end,
 'amount',pg_catalog.jsonb_build_object('minor',v_minor,'currency','USD','exponent',2),
 'unit','item','indicative',false,'observedAt',pg_catalog.to_char(pg_catalog.now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
end$$;

-- Optional internal indicative conversion only. Current exchange_rates schema
-- supports USD/HTG/DOP; no PHP/CAD or synthetic inverse/cross rates. Explicit
-- target is not inferred from shopping country. Match existing financial rate
-- ordering and eight-decimal rate precision; use decimal arithmetic.
-- Never publish converted prices until display currency policy is wired.
create function wantiss_discovery_private.goodies_indicative_conversion(p_id uuid,p_currency text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_price jsonb;v_rate record;v_minor numeric;
begin
 if p_currency is null or p_currency not in ('HTG','DOP') then return null;end if;
 v_price:=wantiss_discovery_private.goodies_base_price('product',p_id);
 if v_price is null then return null;end if;
 if pg_catalog.row_security_active('public.exchange_rates'::pg_catalog.regclass) then raise exception 'Authoritative rate visibility required' using errcode='42501';end if;
 select e.id,pg_catalog.round(e.wantiss_rate,8) rate,e.created_at,e.expires_at into v_rate
 from public.exchange_rates e where e.from_currency='USD' and e.to_currency=p_currency and e.is_active
 and pg_catalog.isfinite(e.created_at) and e.created_at<=pg_catalog.now()
 and e.expires_at>pg_catalog.now() and pg_catalog.isfinite(e.expires_at) and e.expires_at>e.created_at
 and e.wantiss_rate>0 and e.wantiss_rate::text not in ('NaN','Infinity','-Infinity')
 order by e.created_at desc,e.id desc limit 1;
 if not found or v_rate.rate<=0 then return null;end if;
 v_minor:=pg_catalog.round((v_price->'amount'->>'minor')::numeric*v_rate.rate,0);
 if v_minor<0 or v_minor>=1e30::numeric then return null;end if;
 return pg_catalog.jsonb_build_object('amount',pg_catalog.jsonb_build_object('minor',v_minor::text,'currency',p_currency,'exponent',2),
 'rateRef',v_rate.id::text,
 'asOf',pg_catalog.to_char(v_rate.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'expiresAt',pg_catalog.to_char(v_rate.expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
end$$;

-- DB coupon terms are cart-level and conditional, never an automatic product
-- price reduction. Only an actual active applicable source row can be returned;
-- no CMS fallback, no redemption, no personal eligibility or discount claim.
-- Use stricter existing public promotion exclusive expiry boundary.
create function wantiss_discovery_private.goodies_current_coupon(p_business uuid,p_promotion uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_store text;v_result jsonb;
begin
 if p_business is null or p_promotion is null then return null;end if;
 if pg_catalog.row_security_active('public.goodies_promotions'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.goodies_store_schedules'::pg_catalog.regclass) then raise exception 'Authoritative promotion visibility required' using errcode='42501';end if;
 select s.store_id into v_store from public.goodies_store_schedules s where s.business_id=p_business and s.is_live;
 if not found or v_store is null then return null;end if;
 select pg_catalog.jsonb_build_object('promotionId',p.id::text,'code',p.code,'kind',p.discount_type,'discountValue',p.discount_value,
 'minimumMinor',(p.min_subtotal*100)::numeric(100,0)::text,'currency','USD','conditional',true,'expiresAt',p.expires_at)
 into v_result from public.goodies_promotions p where p.id=p_promotion and p.is_active
 and (p.store_id is null or p.store_id=v_store)
 and (p.starts_at is null or (pg_catalog.isfinite(p.starts_at) and p.starts_at<=pg_catalog.now()))
 and (p.expires_at is null or (pg_catalog.isfinite(p.expires_at) and p.expires_at>pg_catalog.now()))
 and (p.starts_at is null or p.expires_at is null or p.expires_at>p.starts_at)
 and p.redemption_count>=0 and (p.max_redemptions is null or p.redemption_count<p.max_redemptions)
 and p.code ~ '^[A-Z0-9_-]{3,40}$'
 and p.min_subtotal::text not in ('NaN','Infinity','-Infinity') and p.min_subtotal>=0 and p.min_subtotal<1e28::numeric and p.min_subtotal=pg_catalog.round(p.min_subtotal,2)
 and p.discount_value::text not in ('NaN','Infinity','-Infinity') and p.discount_value=pg_catalog.round(p.discount_value,2)
 and ((p.discount_type='percent' and p.discount_value>0 and p.discount_value<=100) or (p.discount_type='free_delivery' and p.discount_value=0));
 return v_result;
end$$;

-- Price must pass source validation before a candidate can be finalized/read.
-- Existing product revision and queue capture invalidate price edits. Optional
-- FX and coupon checks are separate, not required for USD base eligibility.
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
 if not wantiss_discovery_private.goodies_price_eligible(p_kind,p_id) then return false;end if;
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
     and wantiss_discovery_private.goodies_price_eligible(c.kind,c.source_id::uuid)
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
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null or p_error is null or p_error not in ('SOURCE_ERROR','STALE_SOURCE','SCOPE_CHANGED','INVALID_PROJECTION','WORKER_ERROR','MERCHANT_BLOCKED','REGION_BLOCKED','AVAILABILITY_BLOCKED','PRICE_BLOCKED') or p_delay is null or p_delay not between 1 and 300 then raise exception 'Invalid retry' using errcode='22023';end if;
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
