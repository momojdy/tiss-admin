\set ON_ERROR_STOP on
-- Disposable PostgreSQL only; no live source or session fixtures.
select pg_sleep(case when extract(second from clock_timestamp())>=50 then 61-extract(second from clock_timestamp()) else 0 end);
begin;
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,recorded_at,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000101','goodies','30000000-0000-4000-8000-000000000001',101,'internal_preview','normal',true,false,true,1,now(),now()+interval '1 hour',now()-interval '1 hour','fixture only','fixture only','editor fixture');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000101');
insert into wantiss_discovery_private.goodies_preview_sources values('70000000-0000-4000-8000-000000000101','20000000-0000-4000-8000-000000000001');
insert into wantiss_discovery_private.goodies_preview_audience(revision,account_id,session_id,expires_at)
values('70000000-0000-4000-8000-000000000101','80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001',now()+interval '30 minutes');
update wantiss_discovery_private.source_adapters set enabled=true;
select set_config('request.jwt.claims','{}',true);
do $$declare w record;begin
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120) loop
  if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'fixture projection failed';end if;
 end loop;
 begin perform public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001');raise exception 'missing session admitted';exception when sqlstate '28000' then null;end;
end$$;
insert into wantiss_discovery_private.goodies_media_dimensions(object_id,object_version,etag,width,height,verified_at)
values('90000000-0000-4000-8000-000000000001','fixture-v1','fixture-etag',640,480,now());
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $$begin
 begin perform public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001');raise exception 'buyer preview escalation';exception when insufficient_privilege then null;end;
end$$;
reset role;
-- Disposable PostgreSQL health/alert delivery scenarios; no real cron jobs.
create schema cron;
create table cron.job(jobid bigint primary key,jobname text,schedule text,active boolean,command text);
create table cron.job_run_details(runid bigint generated always as identity primary key,jobid bigint,status text,start_time timestamptz,end_time timestamptz);
insert into cron.job values(18,'wantiss-goodies-6-1-ph-restricted-acceptance','* * * * *',true,'revision ''70000000-0000-4000-8000-000000000101''');
insert into cron.job_run_details(jobid,status,start_time,end_time) values(18,'succeeded',now()-interval '1 second',clock_timestamp());
insert into wantiss_discovery_private.goodies_preview_session_mode(session_id,account_id,mode,expires_at)
values('81000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','buyer',now()+interval '20 minutes');
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000002","session_id":"81000000-0000-4000-8000-000000000002"}',true);
set local role authenticated;
do $$declare j jsonb;begin
 j:=public.wantiss_goodies_preview_operations_v1();
 if (j->>'lastSuccessAt')::timestamptz>(j->>'serverTime')::timestamptz then raise exception 'Observation predates completed worker';end if;
 if j->>'state' is distinct from 'healthy' or j->>'failedRuns' is distinct from '0' or j->>'staleCandidates' is distinct from '0' then raise exception 'healthy pilot not recognized %',j;end if;
end$$;
reset role;
select 'PASS 6.1-ops-1 actual staff gateway reports scoped healthy scheduled pilot';
savepoint bounded_history;
reset role;
-- Dense shared history must not allow a partial window to claim full pilot health.
insert into cron.job_run_details(jobid,status,start_time,end_time)
select 999,'succeeded',now(),now() from generate_series(1,32768);
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000002","session_id":"81000000-0000-4000-8000-000000000002"}',true);
set local role authenticated;
do $$begin if public.wantiss_goodies_preview_operations_v1()->>'state' is distinct from 'attention' then raise exception 'Incomplete history claimed healthy';end if;end$$;
reset role;
rollback to bounded_history;
release savepoint bounded_history;
select 'PASS 6.1-ops-7 incomplete bounded history cannot claim healthy';

savepoint failed_run;
insert into cron.job_run_details(jobid,status,start_time,end_time) values(18,'failed',now(),now());
do $$begin
 if public.wantiss_goodies_preview_operations_v1()->>'state' is distinct from 'attention' or public.wantiss_goodies_preview_operations_v1()->>'failedRuns' is distinct from '1' then raise exception 'failed tick not surfaced';end if;
end$$;
rollback to failed_run;
release savepoint failed_run;
savepoint stale_run;
update cron.job_run_details set start_time=now()-interval '6 minutes',end_time=now()-interval '5 minutes';
do $$begin if public.wantiss_goodies_preview_operations_v1()->>'state' is distinct from 'attention' then raise exception 'stalled worker not surfaced';end if;end$$;
rollback to stale_run;
release savepoint stale_run;
select 'PASS 6.1-ops-2 failed and stalled workers surface attention without exposing logs';
savepoint stale_candidate;
update wantiss_discovery_private.candidates set source_revision=repeat('0',64) where kind='product';
do $$begin
 if public.wantiss_goodies_preview_operations_v1()->>'state' is distinct from 'attention' or public.wantiss_goodies_preview_operations_v1()->>'staleCandidates' is distinct from '1' then raise exception 'stale source not surfaced';end if;
end$$;
rollback to stale_candidate;
release savepoint stale_candidate;
savepoint foreign_candidate;
update wantiss_discovery_private.candidates set merchant_source_id='20000000-0000-4000-8000-000000000002' where kind='product';
do $$begin
 if public.wantiss_goodies_preview_operations_v1()->>'scopeViolations' is distinct from '1' then raise exception 'foreign index scope not surfaced';end if;
end$$;
rollback to foreign_candidate;
release savepoint foreign_candidate;
select 'PASS 6.1-ops-3 reverse source and scope integrity faults surface staff attention';
savepoint paused;
update wantiss_discovery_private.goodies_preview_session_mode set mode='business';
do $$begin if public.wantiss_goodies_preview_operations_v1()->>'state' is distinct from 'paused' then raise exception 'business pause not recognized';end if;end$$;
rollback to paused;
release savepoint paused;
savepoint closed;
delete from wantiss_discovery_private.feature_release_current;
do $$begin if public.wantiss_goodies_preview_operations_v1()->>'state' is distinct from 'closed' then raise exception 'closed policy not recognized';end if;end$$;
rollback to closed;
release savepoint closed;
select 'PASS 6.1-ops-4 business-mode pause and policy closure are distinct from failures';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
do $$begin
 begin perform public.wantiss_goodies_preview_operations_v1();raise exception 'buyer saw staff operations';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{}',true);
do $$declare r text;begin
 begin perform public.wantiss_goodies_preview_operations_v1();raise exception 'anonymous saw staff operations';exception when sqlstate '28000' then null;end;
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_function_privilege(r,'public.wantiss_goodies_preview_operations_v1()','execute') is distinct from (r='authenticated') then raise exception 'operations grant mismatch';end if;
 end loop;
end$$;
select 'PASS 6.1-ops-5 staff-only operations, no-session denial and narrow gateway grants';
rollback;
select 'PASS 6.1-ops-6 health fault fixtures rolled back';
