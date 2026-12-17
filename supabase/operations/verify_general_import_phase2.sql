-- Phase 2 rollback-only integration verification on main Wantiss database before rollout.
begin;
do $test$
declare b uuid:=gen_random_uuid(); other_b uuid:=gen_random_uuid(); owner_id uuid; admin_id uuid; viewer_id uuid;
 r uuid; r2 uuid; qid uuid; grant_key uuid:=gen_random_uuid(); plan_id uuid:=gen_random_uuid(); plan2 uuid:=gen_random_uuid();
 operation_id uuid:=gen_random_uuid(); reservation uuid; status_result jsonb; data jsonb;
 day_start date:=(now() at time zone 'UTC')::date; month_start date:=date_trunc('month',now() at time zone 'UTC')::date;
 before_count bigint;
begin
 if not exists(select 1 from wantiss_import_private.settings where singleton and not applications_enabled and not imports_enabled)
   or exists(select 1 from wantiss_import_private.access_requests) or exists(select 1 from wantiss_import_private.quota_periods)
   or exists(select 1 from wantiss_import_private.plan_versions) or exists(select 1 from wantiss_import_private.provider_budgets)
   then raise exception 'Phase 2 rollback test requires pre-rollout state'; end if;
 select u.id into admin_id from auth.users u join public.wantiss_admin_staff s on s.user_id=u.id
  where s.role='super_admin' and s.status='active' and u.email_confirmed_at is not null
   and (s.invitation_expires_at is null or s.invitation_expires_at>now()) and (s.invited_at is null or s.invitation_expires_at is null) limit 1;
 select u.id into owner_id from auth.users u join public.profiles p on p.id=u.id where u.id<>admin_id and wantiss_import_private.account_allowed(u.id)
   and not exists(select 1 from public.wantiss_admin_staff s where s.user_id=u.id) limit 1;
 select u.id into viewer_id from auth.users u where u.id not in (owner_id,admin_id) and u.email_confirmed_at is not null
   and not exists(select 1 from public.wantiss_admin_staff s where s.user_id=u.id) limit 1;
 if admin_id is null or owner_id is null or viewer_id is null then raise exception 'Missing rollback test identities'; end if;
 insert into public.businesses(id,name,verification,vendor_id) values
   (b,'General Phase 2 rollback','setup','PHASE2-ROLLBACK-'||b::text),(other_b,'General isolation rollback','verified','PHASE2-ROLLBACK-'||other_b::text);
 insert into public.business_members(business_id,user_id,role) values(b,owner_id,'owner'),(other_b,viewer_id,'owner');
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 -- Ordinary activation is self-service even before business verification. No importer grant.
 perform public.activate_feature(b,'general');
 if not exists(select 1 from public.business_features where business_id=b and feature='general' and status='active') then raise exception 'Self-service activation failed'; end if;
 if exists(select 1 from wantiss_import_private.access where business_id=b) then raise exception 'Activation granted import privilege'; end if;
 begin perform public.wantiss_import_submit_request(b,operation_id,array['taobao'],'Rollback application test',100,true);
  raise exception 'Unverified import request accepted'; exception when insufficient_privilege then null; end;
 begin perform public.activate_feature(other_b,'general'); raise exception 'Cross-business activation allowed'; exception when insufficient_privilege then null; end;
 update public.businesses set verification='verified' where id=b;
 status_result:=public.wantiss_import_get_access(b);
 if status_result->>'access_status'<>'not_approved' then raise exception 'Activation changed approval'; end if;
 begin perform public.wantiss_import_admin_list('requests'); raise exception 'Merchant read admin queue'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_admin_set_policy(true,1000,'Unauthorized owner'); raise exception 'Merchant set policy'; exception when insufficient_privilege then null; end;

 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 perform public.wantiss_import_admin_set_policy(true,1000,'Rollback policy test');
 if not exists(select 1 from wantiss_import_private.settings where singleton and applications_enabled and not imports_enabled and not taobao_enabled and not "1688_enabled") then raise exception 'Phase 2 policy enabled extraction'; end if;
 data:=public.wantiss_import_admin_list('budgets','all','',0,25);
 if data->'settings'->>'applications_enabled'<>'true' or jsonb_array_length(data->'budgets')<>0 then raise exception 'Budget readback failed'; end if;
 perform public.wantiss_import_admin_set_budget('day',day_start,1000,200,'Rollback day budget');
 perform public.wantiss_import_admin_set_budget('month',month_start,1000,200,'Rollback month budget');
 begin perform public.wantiss_import_admin_set_budget('day',day_start,100,101,'Invalid founder reserve');
   raise exception 'Invalid reserve allowed'; exception when invalid_parameter_value then null; end;
 if jsonb_array_length(public.wantiss_import_admin_list('budgets')->'budgets')<>2 then raise exception 'Budget list failed'; end if;

 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 perform public.deactivate_feature(b,'general');
 begin perform public.wantiss_import_submit_request(b,operation_id,array['taobao'],'Rollback application test',100,true); raise exception 'Inactive General submitted review'; exception when object_not_in_prerequisite_state then null; end;
 perform public.activate_feature(b,'general');
 r:=public.wantiss_import_submit_request(b,operation_id,array['taobao','1688'],'Rollback application test',100,true);
 if (select destination_feature from wantiss_import_private.access_requests where id=r)<>'general' then raise exception 'Wrong destination'; end if;

 -- A limited review-view staff account may read only the queue, not approve or set allowances.
 insert into public.wantiss_admin_staff(user_id,display_name,status,role,created_by) values(viewer_id,'Rollback General reviewer','active','staff',admin_id);
 insert into public.wantiss_admin_permission_grants(staff_user_id,permission_key,access_level,reason,granted_by)
 values(viewer_id,'importer.access.review','view','Rollback scoped view grant',admin_id);
 perform set_config('request.jwt.claim.sub',viewer_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer_id,'role','authenticated')::text,true);
 data:=public.wantiss_import_admin_list('requests','submitted','General Phase 2 rollback',0,25);
 if jsonb_array_length(data)<>1 or data->0->>'id'<>r::text then raise exception 'Scoped queue read failed'; end if;
 begin perform public.wantiss_import_review_request(r,'approved','View-only reviewer'); raise exception 'Read-only staff approved'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_admin_list('merchants'); raise exception 'Review permission read allowances'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_admin_list('budgets'); raise exception 'Review permission read budgets'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_admin_list('plans'); raise exception 'Review permission read plans'; exception when insufficient_privilege then null; end;

 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 perform public.wantiss_import_review_request(r,'needs_info','Rollback request for details');
 if not exists(select 1 from public.notifications where user_id=owner_id and destination='business_general' and notification_type='general_import_review' and metadata->>'business_id'=b::text) then raise exception 'Review notice missing'; end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 r2:=public.wantiss_import_submit_request(b,gen_random_uuid(),array['taobao','1688'],'Rollback corrected application',100,true);
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 perform public.wantiss_import_review_request(r2,'approved','Rollback approval');
 if exists(select 1 from wantiss_import_private.quota_periods where business_id=b) then raise exception 'Approval created allowance automatically'; end if;
 before_count:=(select count(*) from public.notifications where user_id=owner_id and notification_type='general_import_review' and metadata->>'business_id'=b::text);
 perform public.wantiss_import_review_request(r2,'approved','Rollback approval');
 if (select count(*) from public.notifications where user_id=owner_id and notification_type='general_import_review' and metadata->>'business_id'=b::text)<>before_count then raise exception 'Replay duplicated notification'; end if;
 qid:=public.wantiss_import_admin_grant_trial(b,grant_key,10,3,2,4,1000,20,2,'Rollback trial grant');
 if qid<>public.wantiss_import_admin_grant_trial(b,grant_key,10,3,2,4,1000,20,2,'Rollback trial grant') then raise exception 'Trial idempotency failed'; end if;
 begin perform public.wantiss_import_admin_grant_trial(b,gen_random_uuid(),10,3,2,4,1000,20,2,'Overlap trial');
  raise exception 'Overlapping trial allowed'; exception when check_violation then null; end;
 data:=public.wantiss_import_admin_list('merchants','approved','General Phase 2 rollback',0,25);
 if jsonb_array_length(data)<>1 or data->0->'quota'->>'id'<>qid::text or data->0->>'active_period'<>'true' then raise exception 'Allowance queue mismatch'; end if;
 perform public.wantiss_import_admin_adjust_trial(qid,4,2,4,1000,20,2,'Rollback adjustment');
 if (select import_limit from wantiss_import_private.quota_periods where id=qid)<>4 then raise exception 'Allowance adjustment failed'; end if;

 if public.wantiss_import_admin_create_plan(plan_id,'rollback_plan','Trial draft',500,'USD',1,4,2,4,1000,20,2,100,20,'Rollback plan draft')<>plan_id then raise exception 'Plan create failed'; end if;
 if public.wantiss_import_admin_create_plan(plan_id,'rollback_plan','Trial draft',500,'USD',1,4,2,4,1000,20,2,100,20,'Rollback plan draft')<>plan_id then raise exception 'Plan replay failed'; end if;
 perform public.wantiss_import_admin_create_plan(plan2,'rollback_plan','New draft',700,'USD',1,5,2,5,1000,20,2,100,20,'Rollback plan version');
 if (select version from wantiss_import_private.plan_versions where id=plan2)<>2 or exists(select 1 from wantiss_import_private.plan_versions where available)
  or exists(select 1 from wantiss_import_private.subscriptions) then raise exception 'Draft plan accidentally activated'; end if;
 if jsonb_array_length(public.wantiss_import_admin_list('plans'))<>2 then raise exception 'Plan list failed'; end if;

 -- Simulate only private reservation controls; no provider dispatch. Deactivation blocks admission and completion.
 update wantiss_import_private.settings set imports_enabled=true,taobao_enabled=true,"1688_enabled"=true where singleton;
 begin
   reservation:=wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'taobao','456','import',1,0,100);
   if (select destination_feature from wantiss_import_private.reservations where id=reservation)<>'general' then raise exception 'Reservation destination mismatch'; end if;
 end;
 begin perform public.wantiss_import_admin_adjust_trial(qid,0,2,4,1000,20,2,'Below reserved usage');
   raise exception 'Adjusted below reserved'; exception when check_violation then null; end;
 begin perform public.wantiss_import_admin_set_budget('day',day_start,100,20,'Budget below reserved');
   raise exception 'Budget cut below reservation'; exception when check_violation then null; end;

 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 if public.wantiss_import_get_access(b)->>'capability_enabled'<>'true' then raise exception 'Active General capability not reported'; end if;
 perform public.deactivate_feature(b,'general');
 if public.wantiss_import_get_access(b)->>'capability_enabled'<>'false' or public.wantiss_import_get_access(b)->>'entitlement_active'<>'true' then raise exception 'Inactive General status gate inconsistent'; end if;
 begin perform wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'taobao','789','import',1,0,100);
  raise exception 'Inactive General reserved'; exception when object_not_in_prerequisite_state then null; end;
 begin perform wantiss_import_private.settle(reservation,1,0,50); raise exception 'Inactive General committed'; exception when insufficient_privilege then null; end;
 if wantiss_import_private.settle(reservation,0,0,50)<>'released' then raise exception 'Deactivated General failed to release costs'; end if;
 if (select status from wantiss_import_private.access where business_id=b)<>'approved' then raise exception 'Feature deactivation changed approval'; end if;
 perform public.activate_feature(b,'general');

 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 perform public.wantiss_import_set_access(b,'suspended','Rollback suspension');
 if not exists(select 1 from public.business_features where business_id=b and feature='general' and status='active') then raise exception 'Import suspension deactivated General'; end if;
 perform public.wantiss_import_set_access(b,'approved','Rollback restore');
 perform public.wantiss_import_admin_revoke_trial(qid,'Rollback revocation');
 if (select revoked_at from wantiss_import_private.quota_periods where id=qid) is null then raise exception 'Trial revoke failed'; end if;
 if not exists(select 1 from public.notifications where user_id=owner_id and destination='business_general' and notification_type='general_import_allowance' and metadata->>'business_id'=b::text) then raise exception 'Allowance notice missing'; end if;
 if exists(select 1 from public.notifications where user_id=viewer_id and metadata->>'business_id'=b::text) then raise exception 'Cross-tenant notice leaked'; end if;
 if has_function_privilege('anon','public.wantiss_import_admin_list(text,text,text,integer,integer)','EXECUTE')
  or has_schema_privilege('authenticated','wantiss_import_private','USAGE') then raise exception 'Unexpected role ACL'; end if;
end $test$;
rollback;
select not exists(select 1 from wantiss_import_private.access_requests)
 and not exists(select 1 from wantiss_import_private.access)
 and not exists(select 1 from wantiss_import_private.plan_versions)
 and not exists(select 1 from wantiss_import_private.quota_periods)
 and not exists(select 1 from wantiss_import_private.provider_budgets)
 and not exists(select 1 from public.businesses where vendor_id like 'PHASE2-ROLLBACK-%')
 and not exists(select 1 from wantiss_import_private.reservations)
 and (select not applications_enabled and not imports_enabled and not taobao_enabled and not "1688_enabled" and max_operation_cost_microusd=0 from wantiss_import_private.settings where singleton)
 as phase2_assertions_passed_and_rolled_back;
