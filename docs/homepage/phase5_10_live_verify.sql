-- Phase 5.10 live read-only verification; no orders, FX updates or coupon redemption.
do $$
declare e record;r text;p jsonb;x jsonb;v_id uuid:=gen_random_uuid();
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Expected gated baseline';end if;
 if wantiss_discovery_private.goodies_usd_minor(0.01) is distinct from '1' or wantiss_discovery_private.goodies_usd_minor(0.001) is not null or wantiss_discovery_private.goodies_usd_minor('NaN'::numeric) is not null then raise exception 'Money boundary';end if;
 if wantiss_discovery_private.goodies_base_price('product',v_id) is not null or wantiss_discovery_private.goodies_price_eligible('product',v_id) then raise exception 'Missing price admitted';end if;
 for e in select w.kind,w.source_id from wantiss_discovery_private.ref_work w where w.feature='goodies' loop
   p:=wantiss_discovery_private.goodies_base_price(e.kind,e.source_id::uuid);
   if e.kind='merchant' and p is not null then raise exception 'Merchant price invented';end if;
   if e.kind='product' and p is not null then
     if p->'amount'->>'currency' is distinct from 'USD' or p->'amount'->>'minor' is distinct from (select wantiss_discovery_private.goodies_usd_minor(price) from public.goodies_products where id=e.source_id::uuid) then raise exception 'Source price mismatch';end if;
     foreach r in array array['HTG','DOP'] loop
       x:=wantiss_discovery_private.goodies_indicative_conversion(e.source_id::uuid,r);
       if x is not null and not exists(select 1 from public.exchange_rates a where a.id=(x->>'rateRef')::uuid and a.from_currency='USD' and a.to_currency=r and a.is_active and a.created_at<=now() and a.expires_at>now() and x->'amount'->>'minor'=round((p->'amount'->>'minor')::numeric*round(a.wantiss_rate,8),0)::text) then raise exception 'FX source mismatch';end if;
     end loop;
     if wantiss_discovery_private.goodies_indicative_conversion(e.source_id::uuid,'PHP') is not null or wantiss_discovery_private.goodies_indicative_conversion(e.source_id::uuid,'CAD') is not null then raise exception 'Unsupported rate fabricated';end if;
   end if;
   if wantiss_discovery_private.goodies_candidate_is_current(e.kind,e.source_id::uuid) then raise exception 'Gated candidate visible';end if;
 end loop;
 if wantiss_discovery_private.goodies_current_coupon(v_id,v_id) is not null then raise exception 'Missing coupon admitted';end if;
 for e in select s.business_id,p.id,wantiss_discovery_private.goodies_current_coupon(s.business_id,p.id) terms from public.goodies_store_schedules s cross join public.goodies_promotions p loop
   if e.terms is not null and e.terms->>'conditional' is distinct from 'true' then raise exception 'Unconditional coupon';end if;
 end loop;
 foreach r in array array['anon','authenticated','service_role'] loop
   execute format('set local role %I',r);
   begin perform wantiss_discovery_private.goodies_base_price('product',v_id);raise exception 'Unexpected price access';exception when insufficient_privilege then null;end;
   begin perform wantiss_discovery_private.goodies_indicative_conversion(v_id,'HTG');raise exception 'Unexpected FX access';exception when insufficient_privilege then null;end;
   begin perform wantiss_discovery_private.goodies_current_coupon(v_id,v_id);raise exception 'Unexpected coupon access';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
end$$;
select 'PASS: minor-unit boundaries, missing source, USD price parity, direct FX provenance/expiry, conditional coupon shape, gated candidates and three-role denial' as result;