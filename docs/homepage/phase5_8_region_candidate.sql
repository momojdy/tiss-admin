-- 5.8: source-bound Goodies country eligibility, not delivery coverage/release.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception '5.8 requires gated empty index without active claims';end if;
end$$;
-- No source DML, no new grants or market mutation. Existing market catalogue
-- and store/business country updates remain authoritative.
-- Canonical codes and reviewed exact aliases only. Never match mutable CMS
-- display names, addresses, partial strings, language, GPS or account country.
create function wantiss_discovery_private.goodies_country_code(p_country text)
returns text language plpgsql immutable security invoker set search_path='' as $$
declare v text;
begin
 if p_country is null or char_length(p_country)>120 or p_country ~ '[[:cntrl:]]' then return null;end if;
 v:=pg_catalog.lower(pg_catalog.btrim(pg_catalog.translate(p_country,'Ï','ï')));
 if v collate "C" ~ '^[a-z]{2}$' then return pg_catalog.upper(v collate "C");end if;
 return case v when 'haiti' then 'HT' when 'haïti' then 'HT'
  when 'dominican republic' then 'DO'
  when 'philippines' then 'PH'
  when 'usa' then 'US' when 'united states' then 'US' when 'united states of america' then 'US'
  when 'canada' then 'CA' else null end;
end$$;

-- Both source countries must independently resolve to the same canonical code.
-- A listed country is a necessary regional condition, not permission to sell.
-- Exact code can resolve any future explicitly listed market without a code
-- release; unsupported free-text names require source normalization/mapping.
create function wantiss_discovery_private.goodies_regional_eligibility(p_business uuid)
returns table(eligible boolean,market_id uuid,reason text)
language plpgsql stable security invoker set search_path='' as $$
declare v_business text;v_store text;v_bcode text;v_scode text;v_id uuid;v_listed boolean;
begin
 if pg_catalog.row_security_active('public.businesses'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.goodies_store_schedules'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.wantiss_shopping_markets'::pg_catalog.regclass) then
   raise exception 'Authoritative regional visibility required' using errcode='42501';
 end if;
 select b.country into v_business from public.businesses b where b.id=p_business;
 if not found then return query select false,null::uuid,'BUSINESS_MISSING'::text;return;end if;
 select s.country into v_store from public.goodies_store_schedules s where s.business_id=p_business;
 if not found then return query select false,null::uuid,'STORE_MISSING'::text;return;end if;
 v_bcode:=wantiss_discovery_private.goodies_country_code(v_business);
 v_scode:=wantiss_discovery_private.goodies_country_code(v_store);
 if v_bcode is null or v_scode is null then return query select false,null::uuid,'COUNTRY_UNRESOLVED'::text;return;end if;
 if v_bcode<>v_scode then return query select false,null::uuid,'COUNTRY_CONFLICT'::text;return;end if;
 select m.market_id,m.is_listed into v_id,v_listed from public.wantiss_shopping_markets m where m.country_code=v_scode;
 if not found or v_listed is distinct from true then return query select false,null::uuid,'MARKET_UNLISTED'::text;return;end if;
 return query select true,v_id,null::text;
end$$;

-- Resolve the actual owning source; no caller-provided merchant identity.
-- Future projection derives the single UUID from this helper, never from
-- client market choice, old hints, or global all-market defaults.
create function wantiss_discovery_private.goodies_ref_market(p_kind text,p_id uuid)
returns uuid language plpgsql stable security invoker set search_path='' as $$
declare v_business uuid;v_market uuid;
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null then return null;end if;
 if pg_catalog.row_security_active('public.goodies_products'::pg_catalog.regclass) then raise exception 'Authoritative product visibility required' using errcode='42501';end if;
 if p_kind='product' then select p.business_id into v_business from public.goodies_products p where p.id=p_id;
 else v_business:=p_id;end if;
 if v_business is null then return null;end if;
 select g.market_id into v_market from wantiss_discovery_private.goodies_regional_eligibility(v_business) g where g.eligible;
 return v_market;
end$$;

-- Existing positive barrier denies unresolved, conflicting or unlisted regions.
-- Temporary regional block remains dirty/retryable; never classified as deleted.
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
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null or p_error is null or p_error not in ('SOURCE_ERROR','STALE_SOURCE','SCOPE_CHANGED','INVALID_PROJECTION','WORKER_ERROR','MERCHANT_BLOCKED','REGION_BLOCKED') or p_delay is null or p_delay not between 1 and 300 then raise exception 'Invalid retry' using errcode='22023';end if;
 update wantiss_discovery_private.ref_work set claim_token=null,lease_until=null,next_attempt_at=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_delay),last_error_code=p_error
 where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp();
 return found;
end$$;

-- Future projection must validate expected market in the SAME transaction as
-- positive CAS and candidate/mapping write. No source row locks or publication
-- authority provided here; current read guard checks exact mapping again.
create function wantiss_discovery_private.lock_current_goodies_market_claim(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_business uuid,p_scope uuid,p_revision text,p_market uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_market is null or not wantiss_discovery_private.lock_current_goodies_claim(p_kind,p_id,p_token,p_claim,p_business,p_scope,p_revision) then return false;end if;
 return coalesce(wantiss_discovery_private.goodies_ref_market(p_kind,p_id)=p_market,false);
end$$;

-- Read-side market-specific gate. p_market is a server-validated effective
-- context UUID from future 5.12, NOT a credential or preference writer.
-- Unlisting is evaluated directly at read/claim, no global merchant fanout;
-- relisting may restore only still-current exact mappings. FK handles deletion.
create function wantiss_discovery_private.goodies_candidate_for_market(p_kind text,p_id uuid,p_market uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(p_market=wantiss_discovery_private.goodies_ref_market(p_kind,p_id)
   and wantiss_discovery_private.goodies_candidate_is_current(p_kind,p_id),false)
$$;

revoke all on all functions in schema wantiss_discovery_private from public,anon,authenticated,service_role;
do $$declare role_name text; r record;begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
   if pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','USAGE') or pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','CREATE') then raise exception 'Discovery schema exposed';end if;
   for r in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' loop
     if pg_catalog.has_function_privilege(role_name,r.oid,'EXECUTE') then raise exception 'Discovery function exposed';end if;
   end loop;
 end loop;
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Discovery must remain gated';end if;
end$$;
