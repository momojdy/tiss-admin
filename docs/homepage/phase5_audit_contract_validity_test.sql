\set ON_ERROR_STOP on
begin;
-- Existing disposable fixtures only. Never run source fixture DML on live data.
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
create temp table audit_deadline as select date_trunc('second',now()+interval '3 seconds') close_at;
update public.goodies_store_schedules set hours=(select jsonb_object_agg(day,jsonb_build_object('open','00:00','close',to_char(close_at at time zone 'UTC','HH24:MI:SS'))) from audit_deadline cross join unnest(array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']) day),scheduled_order_timezone='UTC',accept_scheduled_orders=false where business_id='20000000-0000-4000-8000-000000000001';
insert into wantiss_discovery_private.feature_release_revisions(feature,market_id,revision_number,lifecycle,operational_state,allow_discover,contract_version,effective_from,approval_ref,evidence_ref,reason) values('goodies','30000000-0000-4000-8000-000000000001',1000,'released','normal',true,1,now(),'fixture only','fixture only','fixture only');
insert into wantiss_discovery_private.feature_release_current select feature,market_id,revision from wantiss_discovery_private.feature_release_revisions where revision_number=1000;
update wantiss_discovery_private.source_adapters set enabled=true;
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
do $$declare w record;e jsonb;begin
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120) loop
  if w.source_id in('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') then
   if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'fixture projection failed';end if;
  end if;
 end loop;
 e:=wantiss_discovery_private.goodies_feed_entry('product','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',now()+interval '5 seconds');
 if e is null then raise exception 'fixture entry missing';end if;
 if (e->'listing'->>'validUntil')::timestamptz>(select close_at from audit_deadline) then raise exception 'Listing validity outlives the known closing time';end if;
 if e->>'entryId' is distinct from '["goodies","product","10000000-0000-4000-8000-000000000001"]' then raise exception 'Server identity differs from canonical source tuple';end if;
end$$;
select 'PASS 166 known source-hours boundary caps listing validity and server ID is canonical';
rollback;
-- Pure schedule boundary checks, independent of wall clock or the active fixtures.
do $$declare h jsonb;start_at timestamptz;deadline timestamptz;begin
 h:='{"Saturday":{"open":"00:00","close":"12:00:03"}}';start_at:='2026-12-05T12:00:00.5Z';
 deadline:=wantiss_discovery_private.goodies_schedule_deadline(h,'UTC',start_at,start_at+interval '5 seconds');
 if deadline<>'2026-12-05T12:00:03Z' then raise exception 'second-precision closure %',deadline;end if;
 h:='{"Saturday":{"open":"12:00:03","close":"13:00"}}';
 if wantiss_discovery_private.goodies_schedule_deadline(h,'UTC',start_at,start_at+interval '5 seconds')<>'2026-12-05T12:00:03Z' then raise exception 'opening boundary';end if;
end$$;
select 'PASS 167 second-precision opening and closing validity bounds';
do $$declare h jsonb;start_at timestamptz;begin
 h:='{"Monday":{"open":"22:00","close":"02:00:03"},"Tuesday":{"closed":true}}';start_at:='2026-12-08T02:00:00.5Z';
 if wantiss_discovery_private.goodies_schedule_deadline(h,'UTC',start_at,start_at+interval '5 seconds')<>'2026-12-08T02:00:03Z' then raise exception 'overnight previous-day boundary';end if;
end$$;
select 'PASS 168 overnight closing applies on the following day';
do $$declare h jsonb;start_at timestamptz;begin
 h:='{"Saturday":{"open":"00:00","close":"12:00:03"}}';start_at:='2026-12-05T17:00:00.5Z';
 if wantiss_discovery_private.goodies_schedule_deadline(h,'America/New_York',start_at,start_at+interval '5 seconds')<>'2026-12-05T17:00:03Z' then raise exception 'store timezone boundary';end if;
 if wantiss_discovery_private.goodies_schedule_deadline(h,'Invalid/Timezone',start_at,start_at+interval '5 seconds')<>start_at then raise exception 'invalid timezone was not fail closed';end if;
end$$;
select 'PASS 169 actual timezone conversion and invalid-zone denial';
do $$declare h jsonb;start_at timestamptz;begin
 h:='{"Sunday":{"open":"00:00","close":"00:00"}}';start_at:='2026-03-08T06:59:58.5Z';
 if wantiss_discovery_private.goodies_schedule_deadline(h,'America/New_York',start_at,start_at+interval '5 seconds')<>'2026-03-08T07:00:00Z' then raise exception 'DST transition boundary';end if;
 if wantiss_discovery_private.goodies_schedule_deadline(h,'UTC',start_at,start_at+interval '0.25 seconds')<>start_at+interval '0.25 seconds' then raise exception 'earlier authority expiry lost';end if;
end$$;
select 'PASS 170 DST/grid boundary and earlier authoritative expiry preserved';
do $$declare role_name text;begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
 if has_function_privilege(role_name,'wantiss_discovery_private.goodies_schedule_deadline(jsonb,text,timestamptz,timestamptz)','EXECUTE') then raise exception 'New private function exposed';end if;
 end loop;
end$$;
select 'PASS 171 correction retains no client execution grants';
