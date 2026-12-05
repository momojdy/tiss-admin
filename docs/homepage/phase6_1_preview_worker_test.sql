\set ON_ERROR_STOP on
-- Disposable fixture only. Never use this file on the primary project.
begin;
select set_config('request.jwt.claims','{}',true);
do $test$declare j jsonb;begin
 j:=wantiss_discovery_private.run_goodies_preview_batch('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',10,120);
 if j->>'status' is distinct from 'CLOSED' then raise exception 'worker started with no policy';end if;
 begin perform wantiss_discovery_private.run_goodies_preview_batch('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',11,120);raise exception 'unbounded worker';exception when invalid_parameter_value then null;end;
end$test$;
select 'PASS 6.1-worker-1 default closed, invalid bounds denied';
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000102','goodies','30000000-0000-4000-8000-000000000001',102,'internal_preview','normal',true,false,false,1,now(),now()+interval '1 hour','fixture only','fixture only','restricted worker fixture');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000102');
insert into wantiss_discovery_private.goodies_preview_sources values('70000000-0000-4000-8000-000000000102','20000000-0000-4000-8000-000000000001');
update wantiss_discovery_private.source_adapters set enabled=true where feature='goodies';
do $test$begin
 if wantiss_discovery_private.goodies_preview_worker_ready('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') is not null then raise exception 'worker with no audience';end if;
end$test$;
insert into wantiss_discovery_private.goodies_preview_audience(revision,account_id,session_id,expires_at)
values('70000000-0000-4000-8000-000000000102','80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001',now()+interval '30 minutes');
do $test$begin
 if wantiss_discovery_private.goodies_preview_worker_ready('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') is null then raise exception 'designated source not ready';end if;
 if wantiss_discovery_private.goodies_preview_worker_ready('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002') is not null then raise exception 'unapproved business worker admitted';end if;
end$test$;
select 'PASS 6.1-worker-2 valid audience and designated source are both required';
select wantiss_discovery_private.enqueue_goodies_publication('merchant','20000000-0000-4000-8000-000000000002');
do $test$declare j jsonb;begin
 j:=wantiss_discovery_private.run_goodies_preview_batch('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',10,120);
 if j->>'status' is distinct from 'COMPLETE' or (j->>'claimed')::integer>10 or (j->>'projected')::integer<2 or (j->>'lostLeases')::integer<>0 or (j->>'scopeRetries')::integer<>0 then raise exception 'bounded worker output %',j;end if;
 if (select count(*) from wantiss_discovery_private.candidates where feature='goodies' and merchant_source_id='20000000-0000-4000-8000-000000000001')<>2 then raise exception 'designated candidate count wrong %',j;end if;
 if exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and source_id='20000000-0000-4000-8000-000000000002' and (attempts<>0 or claim_token is not null or not dirty)) then raise exception 'unapproved queue touched';end if;
end$test$;
select 'PASS 6.1-worker-3 bounded scope/ref batch projects actual fixture sources, leaves unrelated work untouched';
delete from wantiss_discovery_private.candidates where feature='goodies' and kind='product' and source_id='10000000-0000-4000-8000-000000000001';
do $test$declare j jsonb;begin
 j:=wantiss_discovery_private.reconcile_goodies_preview_source('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','product',null,10);
 if j->>'status' is distinct from 'COMPLETE' or (j->>'requeued')::integer<1 then raise exception 'missing index not repaired %',j;end if;
 j:=wantiss_discovery_private.run_goodies_preview_batch('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',10,120);
 if not exists(select 1 from wantiss_discovery_private.candidates where feature='goodies' and kind='product' and source_id='10000000-0000-4000-8000-000000000001') then raise exception 'reconciliation projection missing %',j;end if;
end$test$;
select 'PASS 6.1-worker-4 scoped reconciliation repairs missing projection';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
do $test$begin
 begin perform wantiss_discovery_private.run_goodies_preview_batch('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',10,120);raise exception 'session called worker';exception when insufficient_privilege then null;end;
 if exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies','30000000-0000-4000-8000-000000000001','viewMedia') where allowed) then raise exception 'media capability bypass';end if;
end$test$;
select set_config('request.jwt.claims','{}',true);
do $test$declare v_role text;begin
 foreach v_role in array array['anon','authenticated','service_role'] loop
 if has_function_privilege(v_role,'wantiss_discovery_private.run_goodies_preview_batch(uuid,uuid,integer,integer)','EXECUTE') or has_function_privilege(v_role,'wantiss_discovery_private.reconcile_goodies_preview_source(uuid,uuid,text,uuid,integer)','EXECUTE') then raise exception 'worker privilege exposed %',v_role;end if;
 end loop;
end$test$;
select 'PASS 6.1-worker-5 no client worker execution or unapproved media';
delete from wantiss_discovery_private.goodies_preview_sources where revision='70000000-0000-4000-8000-000000000102';
do $test$declare j jsonb;begin
 j:=wantiss_discovery_private.run_goodies_preview_batch('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',10,120);
 if j->>'status' is distinct from 'CLOSED' then raise exception 'revoked source still processed';end if;
end$test$;
select 'PASS 6.1-worker-6 source revocation stops worker';
rollback;
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_audience)
 or exists(select 1 from wantiss_discovery_private.goodies_preview_sources)
 or exists(select 1 from wantiss_discovery_private.feature_release_current)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 then raise exception 'worker fixture residue';end if;
end$test$;
select 'PASS 6.1-worker-7 rollback restores closed baseline';
