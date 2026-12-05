-- Phase 5.8 live verifier: read-only source and catalogue checks, no real mutation.
do $$
declare v_id uuid:=pg_catalog.gen_random_uuid();e record;r text;m uuid;
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Expected gated baseline';end if;
 if wantiss_discovery_private.goodies_country_code('Haïti') is distinct from 'HT' or wantiss_discovery_private.goodies_country_code('United States') is distinct from 'US' or wantiss_discovery_private.goodies_country_code('US/CA') is not null then raise exception 'Country normalization';end if;
 select * into strict e from wantiss_discovery_private.goodies_regional_eligibility(v_id);
 if e.eligible or e.market_id is not null or e.reason is distinct from 'BUSINESS_MISSING' then raise exception 'Unknown merchant admitted';end if;
 if wantiss_discovery_private.goodies_ref_market('product',v_id) is not null then raise exception 'Unknown product mapped';end if;
 for e in select w.kind,w.source_id,wantiss_discovery_private.goodies_ref_market(w.kind,w.source_id::uuid) as market_id from wantiss_discovery_private.ref_work w where w.feature='goodies' loop
   if e.market_id is not null and not exists(select 1 from public.wantiss_shopping_markets where market_id=e.market_id and is_listed) then raise exception 'Unlisted market resolved';end if;
   for m in select market_id from public.wantiss_shopping_markets loop
     if wantiss_discovery_private.goodies_candidate_for_market(e.kind,e.source_id::uuid,m) then raise exception 'Gated candidate visible';end if;
   end loop;
 end loop;
 foreach r in array array['anon','authenticated','service_role'] loop
   execute format('set local role %I',r);
   begin perform * from wantiss_discovery_private.goodies_regional_eligibility(v_id);raise exception 'Unexpected gate access';exception when insufficient_privilege then null;end;
   begin perform wantiss_discovery_private.goodies_candidate_for_market('merchant',v_id,v_id);raise exception 'Unexpected candidate access';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
end$$;
select 'PASS: canonical normalization, unknown source denied, listed-only resolved market, gated candidate check across catalogue, three-role direct SQL denial' as result;