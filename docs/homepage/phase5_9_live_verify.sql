-- Phase 5.9 live verifier: read-only source availability checks, no orders or source DML.
do $$
declare v_id uuid:=pg_catalog.gen_random_uuid();e record;r text;v_at timestamptz:=pg_catalog.now();v_slot timestamptz;
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Expected gated baseline';end if;
 if wantiss_discovery_private.goodies_stock_eligible('approved',true,0,'none','Synthetic',null) or not wantiss_discovery_private.goodies_stock_eligible('approved',true,1,'none','Synthetic',null) then raise exception 'Stock boundary';end if;
 select * into strict e from wantiss_discovery_private.goodies_availability_at('product',v_id,v_at);
 if e.eligible or e.availability is not null or e.reason is distinct from 'SOURCE_MISSING' then raise exception 'Unknown product admitted';end if;
 v_slot:=wantiss_discovery_private.goodies_future_slot('{"Monday":{"open":"09:00","close":"17:00"}}','UTC','10:00','2026-11-23 08:00+00');
 if v_slot is distinct from '2026-11-23 10:00+00'::timestamptz then raise exception 'Future slot boundary';end if;
 for e in select w.kind,w.source_id,g.*,s.hours,s.scheduled_order_timezone,s.scheduled_order_start_time,s.accept_scheduled_orders from wantiss_discovery_private.ref_work w cross join lateral wantiss_discovery_private.goodies_availability_at(w.kind,w.source_id::uuid,v_at) g cross join lateral wantiss_discovery_private.goodies_ref_revision(w.kind,w.source_id::uuid) rv join public.goodies_store_schedules s on s.business_id=rv.business_id where w.feature='goodies' loop
   if e.availability='available' and not public.goodies_hours_allow_order(e.hours,e.scheduled_order_timezone,v_at) then raise exception 'Immediate hours mismatch';end if;
   if e.availability='scheduleRequired' and (e.scheduled_slot is null or not e.accept_scheduled_orders or e.scheduled_slot<=v_at+interval '15 minutes' or not public.goodies_hours_allow_order(e.hours,e.scheduled_order_timezone,e.scheduled_slot) or (e.scheduled_slot at time zone coalesce(nullif(btrim(e.scheduled_order_timezone),''),'UTC'))::time<e.scheduled_order_start_time) then raise exception 'Scheduled slot mismatch';end if;
   if e.eligible is distinct from (e.availability in ('available','scheduleRequired')) and e.availability is not null then raise exception 'Availability shape';end if;
   if wantiss_discovery_private.goodies_candidate_is_current(e.kind,e.source_id::uuid) then raise exception 'Gated candidate visible';end if;
 end loop;
 foreach r in array array['anon','authenticated','service_role'] loop
   execute format('set local role %I',r);
   begin perform * from wantiss_discovery_private.goodies_availability_at('product',v_id,v_at);raise exception 'Unexpected availability access';exception when insufficient_privilege then null;end;
   begin perform wantiss_discovery_private.goodies_future_slot('{}','UTC','10:00',v_at);raise exception 'Unexpected slot access';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
end$$;
select 'PASS: stock boundaries, missing source, exact future slot, live hours/slot parity, gated candidate checks and three-role direct SQL denial' as result;