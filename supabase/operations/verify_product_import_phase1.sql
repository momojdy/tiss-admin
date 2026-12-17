-- Phase 2 adds the ordinary General activation prerequisite; enable it only in rollback fixture.
-- Run as database owner against the primary Wantiss database only BEFORE pilot rollout.
-- All mutations are inside a single transaction and rolled back. No provider or payment calls.
-- Existing users are used only as simulated JWT subjects; no existing account/business is edited.
begin;
do $test$
declare
  b uuid:=gen_random_uuid(); other_business uuid:=gen_random_uuid(); owner_id uuid; admin_id uuid; outsider_id uuid;
  request_id uuid; operation_id uuid:=gen_random_uuid(); r uuid; r2 uuid; q_id uuid; plan_id uuid; sub_id uuid;
  d date:=(now() at time zone 'UTC')::date; m date:=date_trunc('month',now() at time zone 'UTC')::date;
  result jsonb;
begin
  if not exists(select 1 from wantiss_import_private.settings where singleton and not applications_enabled and not imports_enabled)
     or exists(select 1 from wantiss_import_private.access_requests) or exists(select 1 from wantiss_import_private.reservations)
     or exists(select 1 from wantiss_import_private.quota_periods) or exists(select 1 from wantiss_import_private.provider_budgets)
    then raise exception 'Test is only safe before initial rollout'; end if;
  select u.id into admin_id from auth.users u join public.wantiss_admin_staff s on s.user_id=u.id
    where s.role='super_admin' and s.status='active' and u.email_confirmed_at is not null
      and (s.invitation_expires_at is null or s.invitation_expires_at>now())
      and (s.invited_at is null or s.invitation_expires_at is null)
      and wantiss_import_private.account_allowed(u.id) limit 1;
  select u.id into owner_id from auth.users u where u.id<>admin_id and wantiss_import_private.account_allowed(u.id)
    and not exists(select 1 from public.wantiss_admin_staff s where s.user_id=u.id) limit 1;
  select u.id into outsider_id from auth.users u where u.id not in (admin_id,owner_id)
    and not exists(select 1 from public.wantiss_admin_staff s where s.user_id=u.id) limit 1;
  if admin_id is null or owner_id is null or outsider_id is null then raise exception 'Missing test subject identities'; end if;

  -- Assert actual role ACLs, not just simulated identities.
  if has_schema_privilege('anon','wantiss_import_private','USAGE')
      or has_schema_privilege('authenticated','wantiss_import_private','USAGE')
      or has_schema_privilege('service_role','wantiss_import_private','USAGE')
      or has_table_privilege('authenticated','wantiss_import_private.access','INSERT')
      or has_function_privilege('anon','public.wantiss_import_get_access(uuid)','EXECUTE')
      or has_function_privilege('authenticated','wantiss_import_private.reserve(uuid,uuid,uuid,text,text,text,bigint,bigint,bigint)','EXECUTE')
      or not has_function_privilege('authenticated','public.wantiss_import_submit_request(uuid,uuid,text[],text,integer,boolean)','EXECUTE')
    then raise exception 'ACL failure'; end if;

  -- One disposable business per tenant, explicit vendor IDs prevent consuming the legacy vendor-ID generator.
  insert into public.businesses(id,name,verification,vendor_id) values
    (b,'Importer rollback verification','verified','PHASE1-ROLLBACK-'||b::text),
    (other_business,'Importer isolation verification','verified','PHASE1-ROLLBACK-'||other_business::text);
  insert into public.business_members(business_id,user_id,role) values (b,owner_id,'owner'),(other_business,outsider_id,'owner');

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
  perform public.activate_feature(b,'general');
  result:=public.wantiss_import_get_access(b);
  if result->>'access_status'<>'not_approved' or result->>'applications_enabled'<>'false' then raise exception 'Default status mismatch'; end if;
  begin perform public.wantiss_import_get_access(other_business); raise exception 'Cross-business status allowed'; exception when insufficient_privilege then null; end;
  begin perform public.wantiss_import_submit_request(b,operation_id,array['taobao'],'A rollback verification request',100,true);
    raise exception 'Disabled applications allowed'; exception when object_not_in_prerequisite_state then null; end;
  begin perform wantiss_import_private.reserve(b,owner_id,operation_id,'taobao','123','import',1,0,100);
    raise exception 'Unapproved operation allowed'; exception when insufficient_privilege then null; end;

  update wantiss_import_private.settings set applications_enabled=true where singleton;
  request_id:=public.wantiss_import_submit_request(b,operation_id,array['1688','taobao'],'A rollback verification request',100,true);
  if request_id<>public.wantiss_import_submit_request(b,operation_id,array['taobao','1688'],'A rollback verification request',100,true)
    then raise exception 'Request replay failure'; end if;
  begin perform public.wantiss_import_submit_request(b,operation_id,array['taobao'],'Different request payload',100,true);
    raise exception 'Mismatched application replay allowed'; exception when invalid_parameter_value then null; end;
  begin perform public.wantiss_import_submit_request(b,gen_random_uuid(),array['taobao'],'Second review attempt',100,true);
    raise exception 'Duplicate pending request allowed'; exception when object_not_in_prerequisite_state then null; end;
  begin perform public.wantiss_import_review_request(request_id,'approved','Unauthorized merchant attempt');
    raise exception 'Merchant self approval allowed'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
  if public.wantiss_import_review_request(request_id,'approved','Rollback test approval')<>request_id then raise exception 'Review failed'; end if;
  if public.wantiss_import_review_request(request_id,'approved','Rollback test approval')<>request_id then raise exception 'Review replay failed'; end if;
  if (select count(*) from public.wantiss_admin_audit_log where action='product_import_request_reviewed' and resource_id=request_id::text)<>1
    then raise exception 'Approval audit replayed'; end if;

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
  result:=public.wantiss_import_get_access(b);
  if result->>'entitlement_active'<>'false' or result->>'access_status'<>'approved' then raise exception 'Approval incorrectly grants allowance'; end if;
  begin perform wantiss_import_private.reserve(b,owner_id,operation_id,'taobao','123','import',1,0,100);
    raise exception 'Disabled import allowed'; exception when object_not_in_prerequisite_state then null; end;
  update wantiss_import_private.settings set imports_enabled=true,taobao_enabled=true,"1688_enabled"=true,max_operation_cost_microusd=1000 where singleton;
  begin perform wantiss_import_private.reserve(b,owner_id,operation_id,'taobao','123','import',1,0,100);
    raise exception 'Missing entitlement allowed'; exception when object_not_in_prerequisite_state then null; end;

  -- Unverified/non-active paid state must not open an entitlement. No actual subscription is created.
  insert into wantiss_import_private.plan_versions(plan_code,version,display_name,price_minor,currency,interval_months,
    import_limit,refresh_limit,upload_limit,upload_bytes_limit,attempt_limit,concurrency_limit,max_skus,max_assets)
    values('rollback_plan',1,'Rollback only',100,'USD',1,2,1,2,100,20,2,100,20) returning id into plan_id;
  begin update wantiss_import_private.plan_versions set price_minor=200 where id=plan_id;
    raise exception 'Plan terms overwritten'; exception when check_violation then null; end;
  insert into wantiss_import_private.subscriptions(business_id,plan_version_id,payer_user_id,provider,provider_subscription_ref,state,period_start,period_end)
    values(b,plan_id,owner_id,'stripe','rollback-only-'||b::text,'pending',now()-interval '1 minute',now()+interval '1 day') returning id into sub_id;
  begin update wantiss_import_private.subscriptions set state='active' where id=sub_id;
    raise exception 'Unverified subscription activated'; exception when check_violation then null; end;
  insert into wantiss_import_private.quota_periods(business_id,subscription_id,source,grant_key,grant_reason,starts_at,ends_at,
    import_limit,refresh_limit,upload_limit,bytes_limit,attempt_limit,concurrency_limit)
    values(b,sub_id,'subscription',gen_random_uuid(),'Rollback unpaid period',now()-interval '1 minute',now()+interval '1 day',2,1,2,100,20,2) returning id into q_id;
  begin perform wantiss_import_private.reserve(b,owner_id,operation_id,'taobao','123','import',1,0,100);
    raise exception 'Pending subscription granted access'; exception when object_not_in_prerequisite_state then null; end;
  update wantiss_import_private.quota_periods set revoked_at=now() where id=q_id;

  insert into wantiss_import_private.quota_periods(business_id,source,grant_key,grant_reason,starts_at,ends_at,
    import_limit,refresh_limit,upload_limit,bytes_limit,attempt_limit,concurrency_limit)
    values(b,'trial',gen_random_uuid(),'Rollback trial period',now()-interval '1 minute',now()+interval '1 day',1,1,2,100,20,2) returning id into q_id;
  begin insert into wantiss_import_private.quota_periods(business_id,source,grant_key,grant_reason,starts_at,ends_at,
    import_limit,refresh_limit,upload_limit,bytes_limit,attempt_limit,concurrency_limit)
    values(b,'trial',gen_random_uuid(),'Overlap test',now(),now()+interval '1 day',1,1,2,100,20,2);
    raise exception 'Overlapping quota accepted'; exception when check_violation then null; end;
  begin perform wantiss_import_private.reserve(b,owner_id,operation_id,'taobao','123','import',1,0,100);
    raise exception 'Missing global budgets allowed'; exception when object_not_in_prerequisite_state then null; end;
  insert into wantiss_import_private.provider_budgets(kind,period_start,cap_microusd,founder_reserve_microusd)
    values('day',d,1000,200),('month',m,1000,200);

  r:=wantiss_import_private.reserve(b,owner_id,operation_id,'taobao','123','import',1,0,100);
  if r<>wantiss_import_private.reserve(b,owner_id,operation_id,'taobao','123','import',1,0,100) then raise exception 'Reservation replay failure'; end if;
  begin perform wantiss_import_private.reserve(b,owner_id,operation_id,'taobao','456','import',1,0,100);
    raise exception 'Mismatched reservation replay accepted'; exception when invalid_parameter_value then null; end;
  begin perform wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'taobao','456','import',1,0,100);
    raise exception 'Last quota double reserved'; exception when object_not_in_prerequisite_state then null; end;
  if wantiss_import_private.settle(r,0,0,50)<>'released' then raise exception 'Failure did not release'; end if;
  if wantiss_import_private.settle(r,0,0,50)<>'released' then raise exception 'Release replay failure'; end if;
  begin perform wantiss_import_private.settle(r,0,0,51); raise exception 'Conflicting settlement allowed'; exception when invalid_parameter_value then null; end;
  if (select import_used from wantiss_import_private.quota_periods where id=q_id)<>0
    or (select import_reserved from wantiss_import_private.quota_periods where id=q_id)<>0
    or (select attempt_used from wantiss_import_private.quota_periods where id=q_id)<>1
    or (select spent_microusd from wantiss_import_private.provider_budgets where kind='day' and period_start=d)<>50
    then raise exception 'Failure accounting mismatch'; end if;
  r2:=wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'1688','456','import',1,0,100);
  if wantiss_import_private.settle(r2,1,0,80)<>'committed' then raise exception 'Success commit failed'; end if;
  if wantiss_import_private.settle(r2,1,0,80)<>'committed' then raise exception 'Success replay failed'; end if;
  begin perform wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'1688','789','import',1,0,100);
    raise exception 'Consumed quota reused'; exception when object_not_in_prerequisite_state then null; end;
  begin perform wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'1688','789','upload',1,101,0);
    raise exception 'Byte quota exceeded'; exception when object_not_in_prerequisite_state then null; end;
  r:=wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'1688','456','upload',2,100,0);
  if wantiss_import_private.settle(r,2,90,0)<>'committed' then raise exception 'Upload accounting failed'; end if;
  begin perform wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'1688','456','upload',1,5,0);
    raise exception 'Upload count exceeded'; exception when object_not_in_prerequisite_state then null; end;
  begin perform wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'1688','456','refresh',1,0,700);
    raise exception 'Founder reserve overspent'; exception when object_not_in_prerequisite_state then null; end;
  r:=wantiss_import_private.reserve(b,owner_id,gen_random_uuid(),'1688','456','refresh',1,0,100);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
  perform public.wantiss_import_set_access(b,'suspended','Rollback suspension');
  begin perform wantiss_import_private.settle(r,1,0,80);
    raise exception 'Suspended completion allowed'; exception when insufficient_privilege then null; end;
  if wantiss_import_private.settle(r,0,0,101)<>'released' then raise exception 'Suspended failure reconciliation failed'; end if;
  if (select imports_enabled from wantiss_import_private.settings where singleton) then raise exception 'Over-cap cost failed to stop imports'; end if;
  if (select spent_microusd from wantiss_import_private.provider_budgets where kind='day' and period_start=d)<>231
    or (select spent_microusd from wantiss_import_private.provider_budgets where kind='month' and period_start=m)<>231
    or exists(select 1 from wantiss_import_private.provider_budgets where reserved_microusd<>0)
    then raise exception 'Provider budget reconciliation mismatch'; end if;

  perform set_config('request.jwt.claim.sub',outsider_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider_id,'role','authenticated')::text,true);
  begin perform public.wantiss_import_get_access(b); raise exception 'Other tenant read allowed'; exception when insufficient_privilege then null; end;
  begin perform wantiss_import_private.reserve(b,outsider_id,gen_random_uuid(),'1688','456','refresh',1,0,0);
    raise exception 'Other tenant import allowed'; exception when insufficient_privilege then null; end;
end $test$;
rollback;

-- This output must be true; query fails before this point if any assertion fails.
select
  (select not applications_enabled and not imports_enabled and not taobao_enabled and not "1688_enabled"
    and max_operation_cost_microusd=0 from wantiss_import_private.settings where singleton)
  and not exists(select 1 from wantiss_import_private.access_requests)
  and not exists(select 1 from wantiss_import_private.access)
  and not exists(select 1 from wantiss_import_private.reservations)
  and not exists(select 1 from wantiss_import_private.quota_periods)
  and not exists(select 1 from wantiss_import_private.provider_budgets)
  and not exists(select 1 from wantiss_import_private.plan_versions)
  and not exists(select 1 from wantiss_import_private.subscriptions)
  and not exists(select 1 from wantiss_import_private.quota_events)
  and not exists(select 1 from public.businesses where vendor_id like 'PHASE1-ROLLBACK-%')
    as phase1_assertions_passed_and_rolled_back;
