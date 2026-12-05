-- 5.7 live read-only gate and SQL role denial; no real account or source changes.
do $$
declare v_id uuid:=pg_catalog.gen_random_uuid();e record;r text;
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Expected gated baseline';end if;
 select * into strict e from wantiss_discovery_private.goodies_merchant_eligibility(v_id);
 if e.eligible or e.reason is distinct from 'BUSINESS_MISSING' then raise exception 'Unknown merchant admitted';end if;
 for e in select g.eligible,g.reason,g.next_recheck_at,private.goodies_store_accepts_orders(s.business_id) as admission,exists(select 1 from public.business_features f where f.business_id=s.business_id and f.feature='goodies' and f.status='active') as active from public.goodies_store_schedules s cross join lateral wantiss_discovery_private.goodies_merchant_eligibility(s.business_id) g where s.is_live loop
   if e.eligible and (not e.admission or not e.active or e.reason is not null) then raise exception 'Merchant gate contradicts domain authority';end if;
   if e.next_recheck_at is not null and e.next_recheck_at<=now() then raise exception 'Invalid time boundary';end if;
 end loop;
 if wantiss_discovery_private.goodies_candidate_is_current('merchant',v_id) or wantiss_discovery_private.lock_current_goodies_claim('merchant',v_id,gen_random_uuid(),gen_random_uuid(),v_id,gen_random_uuid(),repeat('0',64)) then raise exception 'Disabled or missing source admitted';end if;
 foreach r in array array['anon','authenticated','service_role'] loop
   execute format('set local role %I',r);
   begin perform * from wantiss_discovery_private.goodies_merchant_eligibility(v_id);raise exception 'Unexpected merchant gate access';exception when insufficient_privilege then null;end;
   begin perform wantiss_discovery_private.goodies_candidate_is_current('merchant',v_id);raise exception 'Unexpected current guard access';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
end$$;
select 'PASS: unknown merchant denied, live admission consistency, future boundary, gated current/claim checks and direct SQL denial for three roles' as result;