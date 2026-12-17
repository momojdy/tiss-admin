-- Pre-rollout only: synthetic businesses and fake provider run references; no network calls, commit or real grants.
begin;
do $test$
declare b uuid:=gen_random_uuid(); b2 uuid:=gen_random_uuid(); u uuid; u2 uuid; admin_id uuid; q uuid; q2 uuid;
 r uuid; j uuid; j2 uuid; k uuid:=gen_random_uuid(); c jsonb; v jsonb; tok uuid;
 d date:=(now() at time zone 'UTC')::date; m date:=date_trunc('month',now() at time zone 'UTC')::date;
 payload jsonb; before_count bigint;
begin
 if exists(select 1 from wantiss_import_private.jobs) or exists(select 1 from wantiss_import_private.quota_periods) or
 (select imports_enabled or applications_enabled from wantiss_import_private.settings where singleton) then raise exception 'Pre-rollout only'; end if;
 select s.user_id into admin_id from public.wantiss_admin_staff s join auth.users a on a.id=s.user_id where s.role='super_admin' and s.status='active' and a.email_confirmed_at is not null and (s.invitation_expires_at is null or s.invitation_expires_at>now()) and (s.invited_at is null or s.invitation_expires_at is null) limit 1;
 select a.id into u from auth.users a join public.profiles p on p.id=a.id where a.id<>admin_id and wantiss_import_private.account_allowed(a.id) and not exists(select 1 from public.wantiss_admin_staff s where s.user_id=a.id) limit 1;
 select a.id into u2 from auth.users a join public.profiles p on p.id=a.id where a.id not in (admin_id,u) and wantiss_import_private.account_allowed(a.id) and not exists(select 1 from public.wantiss_admin_staff s where s.user_id=a.id) limit 1;
 if admin_id is null or u is null or u2 is null then raise exception 'Missing fixture identities'; end if;
 insert into public.businesses(id,name,verification,vendor_id) values(b,'Import phase3 rollback','verified','P3-ROLLBACK-'||b::text),(b2,'Import phase3 isolation','verified','P3-ROLLBACK-'||b2::text);
 insert into public.business_members(business_id,user_id,role) values(b,u,'owner'),(b2,u2,'owner');
 perform set_config('request.jwt.claim.sub',u::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 perform public.activate_feature(b,'general');
 begin perform public.wantiss_import_start_job(b,k,'taobao','123'); raise exception 'Unapproved admitted'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_list_jobs(b2); raise exception 'Cross tenant list'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_admin_jobs(); raise exception 'Merchant read provider queue'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',admin_id::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 perform public.wantiss_import_admin_set_policy(true,25000,'Rollback only');
 perform public.wantiss_import_admin_set_budget('day',d,1000000,100000,'Rollback day');
 perform public.wantiss_import_admin_set_budget('month',m,1000000,100000,'Rollback month');
 perform set_config('request.jwt.claim.sub',u::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 r:=public.wantiss_import_submit_request(b,gen_random_uuid(),array['taobao','1688'],'Test source import workflow',10,true);
 perform set_config('request.jwt.claim.sub',admin_id::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 perform public.wantiss_import_review_request(r,'approved','Rollback approval');
 q:=public.wantiss_import_admin_grant_trial(b,gen_random_uuid(),10,20,0,0,0,40,5,'Rollback allowance');
 perform set_config('request.jwt.claim.sub',u2::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',u2,'role','authenticated')::text,true);
 perform public.activate_feature(b2,'general');
 r:=public.wantiss_import_submit_request(b2,gen_random_uuid(),array['taobao','1688'],'Test isolated source import',10,true);
 perform set_config('request.jwt.claim.sub',admin_id::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 perform public.wantiss_import_review_request(r,'approved','Rollback approval');
 q2:=public.wantiss_import_admin_grant_trial(b2,gen_random_uuid(),10,20,0,0,0,40,5,'Rollback allowance');
 perform set_config('request.jwt.claim.sub',u::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 begin perform public.wantiss_import_start_job(b,k,'taobao','123'); raise exception 'Disabled extraction admitted'; exception when object_not_in_prerequisite_state then null; end;
 update wantiss_import_private.settings set imports_enabled=true,taobao_enabled=true,"1688_enabled"=true where singleton;
 v:=public.wantiss_import_start_job(b,k,'taobao','123');j:=(v->>'id')::uuid;
 if j<>(public.wantiss_import_start_job(b,k,'taobao','123')->>'id')::uuid then raise exception 'Idempotent replay wrong job'; end if;
 begin perform public.wantiss_import_start_job(b,k,'taobao','456'); raise exception 'Mismatched replay accepted'; exception when invalid_parameter_value then null; end;
 if (select import_reserved from wantiss_import_private.quota_periods where id=q)<>1 or (select reserved_microusd from wantiss_import_private.provider_budgets where kind='day')<>10000 then raise exception 'Reservation mismatch'; end if;
 perform set_config('request.jwt.claim.sub',u2::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',u2,'role','authenticated')::text,true);
 begin perform public.wantiss_import_start_job(b2,gen_random_uuid(),'taobao','123'); raise exception 'Duplicate active source admitted'; exception when object_not_in_prerequisite_state then null; end;
 if (select attempt_used from wantiss_import_private.quota_periods where id=q2)<>0 then raise exception 'Failed duplicate consumed quota'; end if;
 begin perform public.wantiss_import_cancel_job(b2,j); raise exception 'Cross business cancel'; exception when no_data_found then null; end;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 if c->>'action'<>'dispatch' or c->>'job_id'<>j::text or c->>'adapter'<>'taobao_v1' then raise exception 'Wrong claim'; end if;
 if public.wantiss_import_worker_can_dispatch(j,gen_random_uuid()) then raise exception 'Wrong fence authorized'; end if;
 if not public.wantiss_import_worker_can_dispatch(j,tok) or public.wantiss_import_worker_can_dispatch(j,tok) then raise exception 'Preflight replay unsafe'; end if;
 if public.wantiss_import_worker_claim() is not null then raise exception 'Double claim'; end if;
 if not public.wantiss_import_worker_record_run(j,tok,'FixtureRun000001','FixtureBuild0001') then raise exception 'Record run failed'; end if;
 update wantiss_import_private.jobs set next_action_at=now() where id=j;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 if c->>'action'<>'poll' or c->>'provider_run_id'<>'FixtureRun000001' then raise exception 'Poll not same run'; end if;
 payload:=jsonb_build_object('platform','taobao','source_product_id','123','adapter','taobao_v1','data',jsonb_build_object('title','Fixture only','price',5));
 if public.wantiss_import_worker_finish(j,gen_random_uuid(),'FixtureRun000001',1000,'success',payload)<>'stale' then raise exception 'Stale fence settled'; end if;
 if public.wantiss_import_worker_finish(j,tok,'FixtureRun000001',1000,'success',payload)<>'ready' then raise exception 'Finish failed'; end if;
 if public.wantiss_import_worker_finish(j,tok,'FixtureRun000001',1000,'success',payload)<>'stale' then raise exception 'Replay settled'; end if;
 if (select import_used from wantiss_import_private.quota_periods where id=q)<>1 or (select spent_microusd from wantiss_import_private.provider_budgets where kind='day')<>1000 then raise exception 'Settlement mismatch'; end if;
 v:=public.wantiss_import_start_job(b2,gen_random_uuid(),'taobao','123');j2:=(v->>'id')::uuid;
 if v->>'state'<>'ready' or v->>'cache_hit'<>'true' or j=j2 or (select import_used from wantiss_import_private.quota_periods where id=q2)<>1 then raise exception 'Independent cache hit failed'; end if;
 if (select count(*) from wantiss_import_private.attempts)<>1 or (select spent_microusd from wantiss_import_private.provider_budgets where kind='day')<>1000 then raise exception 'Cache charged provider'; end if;
 if jsonb_array_length(public.wantiss_import_list_jobs(b2))<>1 or public.wantiss_import_list_jobs(b2)->0 ? 'snapshot_id' then raise exception 'Merchant leaked snapshot'; end if;
 -- 1688 bounded fallback: known primary charge, second attempt consumes quota, combined settlement.
 v:=public.wantiss_import_start_job(b2,gen_random_uuid(),'1688','456');j2:=(v->>'id')::uuid;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 if not public.wantiss_import_worker_can_dispatch(j2,tok) then raise exception 'Primary preflight'; end if;
 perform public.wantiss_import_worker_record_run(j2,tok,'FixtureRun000002','FixtureBuild0002');
 update wantiss_import_private.jobs set next_action_at=now() where id=j2;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 if public.wantiss_import_worker_finish(j2,tok,'FixtureRun000002',2000,'no_result',null)<>'fallback_queued' then raise exception 'Fallback not queued'; end if;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 if c->>'adapter'<>'1688_fallback_v1' or c->>'cost_cap_microusd'<>'15000' then raise exception 'Wrong fallback'; end if;
 if not public.wantiss_import_worker_can_dispatch(j2,tok) then raise exception 'Fallback preflight'; end if;
 perform public.wantiss_import_worker_record_run(j2,tok,'FixtureRun000003','FixtureBuild0003');
 update wantiss_import_private.jobs set next_action_at=now() where id=j2;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 if public.wantiss_import_worker_finish(j2,tok,'FixtureRun000003',3000,'provider_failed',null)<>'provider_failed' then raise exception 'Fallback not terminal'; end if;
 if (select attempt_used from wantiss_import_private.quota_periods where id=q2)<>3 or (select import_used from wantiss_import_private.quota_periods where id=q2)<>1 or (select spent_microusd from wantiss_import_private.provider_budgets where kind='day')<>6000 then raise exception 'Combined accounting mismatch'; end if;
 -- Unknown dispatch quarantined; source/allowance/cap remain reserved; recovered known run, one settlement.
 v:=public.wantiss_import_start_job(b2,gen_random_uuid(),'taobao','789');j2:=(v->>'id')::uuid;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 if not public.wantiss_import_worker_can_dispatch(j2,tok) then raise exception 'Uncertain preflight'; end if;
 perform public.wantiss_import_worker_defer(j2,tok,true,'dispatch_uncertain');
 if public.wantiss_import_worker_claim() is not null or (select state from wantiss_import_private.jobs where id=j2)<>'reconcile' or (select import_reserved from wantiss_import_private.quota_periods where id=q2)<>1 then raise exception 'Ambiguous dispatch retried or released'; end if;
 if not public.wantiss_import_worker_recover_run(j2,'FixtureRun000004','FixtureBuild0004') then raise exception 'Reconciliation attach failed'; end if;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 perform public.deactivate_feature(b2,'general');
 if public.wantiss_import_worker_finish(j2,tok,'FixtureRun000004',1000,'success',jsonb_build_object('platform','taobao','source_product_id','789','adapter','taobao_v1','data',jsonb_build_object('title','Fixture'))) <> 'access_changed' then raise exception 'Deactivation allowed completion'; end if;
 if (select spent_microusd from wantiss_import_private.provider_budgets where kind='day')<>7000 then raise exception 'Actual incurred cost lost'; end if;
 perform public.activate_feature(b2,'general');
 v:=public.wantiss_import_start_job(b2,gen_random_uuid(),'taobao','1000');j2:=(v->>'id')::uuid;
 if public.wantiss_import_cancel_job(b2,j2)->>'state'<>'cancelled' then raise exception 'Queued cancel failed'; end if;
 -- A stale dispatch with unknown result is quarantined; no auto retry.
 v:=public.wantiss_import_start_job(b2,gen_random_uuid(),'taobao','1001');j2:=(v->>'id')::uuid;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 perform public.wantiss_import_worker_can_dispatch(j2,tok);
 update wantiss_import_private.jobs set lease_until=now()-interval '1 second' where id=j2;
 if public.wantiss_import_worker_claim()->>'action'<>'quarantined' or public.wantiss_import_worker_claim() is not null then raise exception 'Stale dispatch retried'; end if;
 -- Poll budget is finite. A pinned known run is held for reconciliation rather than redispatched.
 v:=public.wantiss_import_start_job(b2,gen_random_uuid(),'taobao','1002');j2:=(v->>'id')::uuid;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 perform public.wantiss_import_worker_can_dispatch(j2,tok);
 perform public.wantiss_import_worker_record_run(j2,tok,'FixtureRun000005','FixtureBuild0005');
 update wantiss_import_private.attempts set poll_count=12 where job_id=j2;
 update wantiss_import_private.jobs set next_action_at=now() where id=j2;
 if public.wantiss_import_worker_claim()->>'action'<>'quarantined' then raise exception 'Poll bound not enforced'; end if;
 -- Cost overrun stops new extraction and books the full known charge.
 v:=public.wantiss_import_start_job(b2,gen_random_uuid(),'taobao','1003');j2:=(v->>'id')::uuid;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 perform public.wantiss_import_worker_can_dispatch(j2,tok);
 perform public.wantiss_import_worker_record_run(j2,tok,'FixtureRun000006','FixtureBuild0006');
 update wantiss_import_private.jobs set next_action_at=now() where id=j2;
 c:=public.wantiss_import_worker_claim();tok:=(c->>'lease_token')::uuid;
 if public.wantiss_import_worker_finish(j2,tok,'FixtureRun000006',11000,'provider_failed',null)<>'cost_overrun' then raise exception 'Cost overrun not contained'; end if;
 if (select imports_enabled from wantiss_import_private.settings where singleton) or (select spent_microusd from wantiss_import_private.provider_budgets where kind='day')<>18000 then raise exception 'Cost breaker or full cost accounting failed'; end if;
 -- Real role ACLs separately verified below; provider management scoped.
 perform set_config('request.jwt.claim.sub',admin_id::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 if jsonb_array_length(public.wantiss_import_admin_jobs())<>8 then raise exception 'Admin job queue mismatch'; end if;
 if has_function_privilege('authenticated','public.wantiss_import_worker_claim()','execute') or has_function_privilege('anon','public.wantiss_import_start_job(uuid,uuid,text,text)','execute') or not has_function_privilege('service_role','public.wantiss_import_worker_claim()','execute') then raise exception 'Role privileges unsafe'; end if;
end $test$;
rollback;
select not exists(select 1 from wantiss_import_private.jobs) and not exists(select 1 from wantiss_import_private.attempts) and not exists(select 1 from wantiss_import_private.source_snapshots)
 and not exists(select 1 from wantiss_import_private.quota_periods) and not exists(select 1 from wantiss_import_private.provider_budgets)
 and not exists(select 1 from public.businesses where vendor_id like 'P3-ROLLBACK-%')
 and (select not imports_enabled and not applications_enabled and not taobao_enabled and not "1688_enabled" and max_operation_cost_microusd=0 from wantiss_import_private.settings where singleton) as phase3_assertions_passed_and_rolled_back;
