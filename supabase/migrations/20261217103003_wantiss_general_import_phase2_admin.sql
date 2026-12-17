-- Wantiss Phase 2: General physical products and guarded importer administration.
-- Existing feature tables, checkout, payments and provider worker are untouched.
alter table wantiss_import_private.access_requests add column destination_feature text not null default 'general' check (destination_feature='general');
alter table wantiss_import_private.reservations add column destination_feature text not null default 'general' check (destination_feature='general');
comment on column wantiss_import_private.access_requests.destination_feature is 'General owns physical-product imports; never Goodies or Globiz.';
comment on column wantiss_import_private.reservations.destination_feature is 'General only; future publishing is a separate owning-domain operation.';

create function wantiss_import_private.require_admin(p_key text,p_level text) returns void
language plpgsql stable set search_path='' as $$
begin
  if not wantiss_import_private.account_allowed(auth.uid()) or not public.wantiss_has_permission(p_key,p_level) then
    raise exception 'IMPORT_ADMIN_PERMISSION_REQUIRED' using errcode='42501';
  end if;
end $$;
create function wantiss_import_private.require_other_business(p_business uuid) returns void
language plpgsql stable set search_path='' as $$
begin
  if exists(select 1 from public.business_members where business_id=p_business and user_id=auth.uid()) then
    raise exception 'IMPORT_SELF_MANAGEMENT_FORBIDDEN' using errcode='42501';
  end if;
end $$;
create function wantiss_import_private.require_reason(p_reason text) returns void
language plpgsql immutable set search_path='' as $$
begin
  if p_reason is null or length(btrim(p_reason)) not between 3 and 500 then
    raise exception 'IMPORT_REASON_REQUIRED' using errcode='22023';
  end if;
end $$;

-- Existing notifications feed, merchant-only destination; no push provider integration.
create function wantiss_import_private.notify_general_business(p_business uuid,p_type text,p_title text,p_body text) returns void
language sql set search_path='' as $$
  insert into public.notifications(user_id,title,body,feature_name,notification_type,destination,metadata)
  select distinct bm.user_id,p_title,p_body,'General',p_type,'business_general',
    jsonb_build_object('business_id',p_business,'feature','general','destination','business_general')
  from public.business_members bm join public.profiles p on p.id=bm.user_id
  where bm.business_id=p_business and bm.role in ('owner','admin');
$$;
create function wantiss_import_private.notify_review_change() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.status is distinct from old.status then
   perform wantiss_import_private.notify_general_business(new.business_id,'general_import_review','General import application',
      case new.status when 'approved' then 'Your import access is approved. Check your allowance in General.'
      when 'needs_info' then 'Additional information is required. Open General to review and resubmit.'
      when 'rejected' then 'Your application was not approved. Open General to review the decision.'
      else 'Your application status changed.' end);
 end if;
 return new;
end $$;
create trigger import_notify_review after update of status on wantiss_import_private.access_requests
for each row execute function wantiss_import_private.notify_review_change();
create function wantiss_import_private.notify_access_change() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.status is distinct from old.status then
   perform wantiss_import_private.notify_general_business(new.business_id,'general_import_access','General import access',
      case new.status when 'approved' then 'Your import access has been restored.' when 'suspended' then 'Your import access has been suspended.'
      else 'Your import access has been revoked.' end);
 end if;
 return new;
end $$;
create trigger import_notify_access after update of status on wantiss_import_private.access
for each row execute function wantiss_import_private.notify_access_change();

-- Four independent read surfaces. No raw supplier data or payment credentials.
create function public.wantiss_import_admin_list(p_section text,p_filter text default 'all',p_search text default '',p_offset integer default 0,p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; v_search text:=btrim(coalesce(p_search,''));
begin
 if p_offset is null or p_offset not between 0 and 100000 or p_limit is null or p_limit not between 1 and 100 or length(v_search)>160
    then raise exception 'IMPORT_INVALID_PAGE' using errcode='22023'; end if;
 if p_section='requests' then
   perform wantiss_import_private.require_admin('importer.access.review','view');
   if p_filter is null or p_filter not in ('all','submitted','approved','needs_info','rejected') then raise exception 'IMPORT_INVALID_FILTER' using errcode='22023'; end if;
   select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
      select r.id,r.business_id,b.name as business_name,b.vendor_id,b.verification,r.platforms,r.purpose,r.estimated_monthly_imports,
        r.rights_acknowledged,r.status,r.decision_reason,r.created_at,r.decision_at,a.status as access_status,a.reason as access_reason,
        r.destination_feature,exists(select 1 from public.business_members bm where bm.business_id=b.id and bm.user_id=auth.uid()) as self_business
      from wantiss_import_private.access_requests r join public.businesses b on b.id=r.business_id
      left join wantiss_import_private.access a on a.business_id=r.business_id
      where (p_filter='all' or r.status=p_filter) and (v_search='' or b.name ilike '%'||v_search||'%' or b.vendor_id ilike '%'||v_search||'%')
      order by r.created_at desc,r.id desc offset p_offset limit p_limit
    ) x;
 elsif p_section='merchants' then
   perform wantiss_import_private.require_admin('importer.usage.adjust','view');
   if p_filter is null or p_filter not in ('all','approved','suspended','revoked') then raise exception 'IMPORT_INVALID_FILTER' using errcode='22023'; end if;
   select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
      select a.business_id,b.name as business_name,b.vendor_id,b.verification,a.status as access_status,a.platforms,a.updated_at,
        exists(select 1 from public.business_members bm where bm.business_id=b.id and bm.user_id=auth.uid()) as self_business,
        case when q.id is null then null else to_jsonb(q)-'grant_key'-'subscription_id' end as quota,
        (q.id is not null and q.revoked_at is null and q.starts_at<=now() and q.ends_at>now() and
          (q.source='trial' or exists(select 1 from wantiss_import_private.subscriptions sub where sub.id=q.subscription_id and sub.state='active' and sub.verified_at is not null and sub.period_start<=now() and sub.period_end>now()))) as active_period
      from wantiss_import_private.access a join public.businesses b on b.id=a.business_id
      left join lateral (select z.* from wantiss_import_private.quota_periods z where z.business_id=a.business_id
         order by (z.revoked_at is null and z.starts_at<=now() and z.ends_at>now()) desc,z.starts_at desc,z.id desc limit 1) q on true
      where (p_filter='all' or a.status=p_filter) and (v_search='' or b.name ilike '%'||v_search||'%' or b.vendor_id ilike '%'||v_search||'%')
      order by a.updated_at desc,a.business_id offset p_offset limit p_limit
    ) x;
 elsif p_section='plans' then
   perform wantiss_import_private.require_admin('importer.plans.manage','view');
   select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
      select p.* from wantiss_import_private.plan_versions p where v_search='' or p.plan_code ilike '%'||v_search||'%' or p.display_name ilike '%'||v_search||'%'
      order by p.created_at desc,p.id desc offset p_offset limit p_limit) x;
 elsif p_section='budgets' then
   perform wantiss_import_private.require_admin('importer.provider.manage','view');
   select jsonb_build_object('settings',to_jsonb(s),'budgets',coalesce((select jsonb_agg(to_jsonb(x)) from
      (select * from wantiss_import_private.provider_budgets order by period_start desc,kind offset p_offset limit p_limit) x),'[]'::jsonb))
   into result from wantiss_import_private.settings s where singleton;
 else raise exception 'IMPORT_INVALID_SECTION' using errcode='22023';
 end if;
 return result;
end $$;

-- Trial allowances only. Subscription periods must be created by a verified billing lifecycle in Phase 6.
create function public.wantiss_import_admin_grant_trial(p_business_id uuid,p_grant_key uuid,p_days integer,
 p_import_limit bigint,p_refresh_limit bigint,p_upload_limit bigint,p_bytes_limit bigint,p_attempt_limit bigint,p_concurrency_limit integer,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare a wantiss_import_private.access%rowtype; existing wantiss_import_private.quota_periods%rowtype; result_id uuid;
begin
 perform wantiss_import_private.require_admin('importer.usage.adjust','manage');
 perform wantiss_import_private.require_other_business(p_business_id);
 perform wantiss_import_private.require_reason(p_reason);
 if p_grant_key is null or p_days is null or p_days not between 1 and 366 or p_import_limit is null or p_import_limit not between 1 and 1000000
   or p_refresh_limit is null or p_refresh_limit not between 0 and 1000000 or p_upload_limit is null or p_upload_limit not between 0 and 1000000
   or p_bytes_limit is null or p_bytes_limit not between 0 and 1000000000000 or p_attempt_limit is null or p_attempt_limit not between 1 and 1000000
   or p_concurrency_limit is null or p_concurrency_limit not between 1 and 100 then raise exception 'IMPORT_INVALID_ALLOWANCE' using errcode='22023'; end if;
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into a from wantiss_import_private.access where business_id=p_business_id for update;
 if a.status is distinct from 'approved' or not exists(select 1 from public.business_members bm where bm.business_id=p_business_id and bm.role='owner'
   and wantiss_import_private.member_allowed(p_business_id,bm.user_id,true)) then raise exception 'IMPORT_APPROVAL_REQUIRED' using errcode='42501'; end if;
 select * into existing from wantiss_import_private.quota_periods where business_id=p_business_id and grant_key=p_grant_key;
 if found then
   if existing.source<>'trial' or extract(epoch from existing.ends_at-existing.starts_at)<>p_days*86400
     or existing.import_limit<>p_import_limit or existing.refresh_limit<>p_refresh_limit or existing.upload_limit<>p_upload_limit
     or existing.bytes_limit<>p_bytes_limit or existing.attempt_limit<>p_attempt_limit or existing.concurrency_limit<>p_concurrency_limit
     or existing.grant_reason<>btrim(p_reason) then raise exception 'IMPORT_GRANT_REPLAY_CONFLICT' using errcode='22023'; end if;
   return existing.id;
 end if;
 insert into wantiss_import_private.quota_periods(business_id,source,grant_key,grant_reason,starts_at,ends_at,import_limit,refresh_limit,upload_limit,bytes_limit,attempt_limit,concurrency_limit)
 values(p_business_id,'trial',p_grant_key,btrim(p_reason),now(),now()+p_days*interval '24 hours',p_import_limit,p_refresh_limit,p_upload_limit,p_bytes_limit,p_attempt_limit,p_concurrency_limit)
 returning id into result_id;
 insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,after_state)
 values(auth.uid(),'product_import_trial_granted','product_import_quota',result_id::text,btrim(p_reason),
 jsonb_build_object('business_id',p_business_id,'days',p_days,'import_limit',p_import_limit,'refresh_limit',p_refresh_limit,'upload_limit',p_upload_limit,'bytes_limit',p_bytes_limit,'attempt_limit',p_attempt_limit,'concurrency_limit',p_concurrency_limit));
 perform wantiss_import_private.notify_general_business(p_business_id,'general_import_allowance','General import allowance','A trial allowance was assigned. Open General for the limits and expiry.');
 return result_id;
end $$;

-- Absolute limit adjustments, never reset counters, never edit a paid period.
create function public.wantiss_import_admin_adjust_trial(p_quota_id uuid,p_import_limit bigint,p_refresh_limit bigint,p_upload_limit bigint,p_bytes_limit bigint,p_attempt_limit bigint,p_concurrency_limit integer,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare q wantiss_import_private.quota_periods%rowtype; b uuid;
begin
 perform wantiss_import_private.require_admin('importer.usage.adjust','manage');
 perform wantiss_import_private.require_reason(p_reason);
 if p_import_limit is null or p_import_limit not between 0 and 1000000 or p_refresh_limit is null or p_refresh_limit not between 0 and 1000000 or p_upload_limit is null or p_upload_limit not between 0 and 1000000
   or p_bytes_limit is null or p_bytes_limit not between 0 and 1000000000000 or p_attempt_limit is null or p_attempt_limit not between 0 and 1000000
   or p_concurrency_limit is null or p_concurrency_limit not between 1 and 100 then raise exception 'IMPORT_INVALID_ALLOWANCE' using errcode='22023'; end if;
 perform 1 from wantiss_import_private.settings where singleton for update;
 select business_id into b from wantiss_import_private.quota_periods where id=p_quota_id;
 if not found then raise exception 'IMPORT_QUOTA_NOT_FOUND' using errcode='P0002'; end if;
 perform wantiss_import_private.require_other_business(b);
 perform 1 from wantiss_import_private.access where business_id=b and status='approved' for update;
 if not found then raise exception 'IMPORT_APPROVAL_REQUIRED' using errcode='42501'; end if;
 select * into q from wantiss_import_private.quota_periods where id=p_quota_id for update;
 if q.source<>'trial' or q.revoked_at is not null or q.starts_at>now() or q.ends_at<=now()
  then raise exception 'IMPORT_ACTIVE_TRIAL_REQUIRED' using errcode='55000'; end if;
 if p_import_limit<q.import_used+q.import_reserved or p_refresh_limit<q.refresh_used+q.refresh_reserved
    or p_upload_limit<q.upload_used+q.upload_reserved or p_bytes_limit<q.bytes_used+q.bytes_reserved or p_attempt_limit<q.attempt_used
    then raise exception 'IMPORT_LIMIT_BELOW_USAGE' using errcode='23514'; end if;
 if (q.import_limit,q.refresh_limit,q.upload_limit,q.bytes_limit,q.attempt_limit,q.concurrency_limit)
   is not distinct from (p_import_limit,p_refresh_limit,p_upload_limit,p_bytes_limit,p_attempt_limit,p_concurrency_limit) then return; end if;
 update wantiss_import_private.quota_periods set import_limit=p_import_limit,refresh_limit=p_refresh_limit,upload_limit=p_upload_limit,bytes_limit=p_bytes_limit,attempt_limit=p_attempt_limit,concurrency_limit=p_concurrency_limit where id=q.id;
 insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
 values(auth.uid(),'product_import_trial_adjusted','product_import_quota',q.id::text,btrim(p_reason),to_jsonb(q)-'grant_key',
 (select to_jsonb(x)-'grant_key' from wantiss_import_private.quota_periods x where x.id=q.id));
 perform wantiss_import_private.notify_general_business(b,'general_import_allowance','General import allowance','Your trial limits were updated. Open General to review the allowance.');
end $$;

create function public.wantiss_import_admin_revoke_trial(p_quota_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare q wantiss_import_private.quota_periods%rowtype; b uuid;
begin
 perform wantiss_import_private.require_admin('importer.usage.adjust','manage');
 perform wantiss_import_private.require_reason(p_reason);
 perform 1 from wantiss_import_private.settings where singleton for update;
 select business_id into b from wantiss_import_private.quota_periods where id=p_quota_id;
 if not found then raise exception 'IMPORT_QUOTA_NOT_FOUND' using errcode='P0002'; end if;
 perform wantiss_import_private.require_other_business(b);
 perform 1 from wantiss_import_private.access where business_id=b for update;
 select * into q from wantiss_import_private.quota_periods where id=p_quota_id for update;
 if q.source<>'trial' then raise exception 'IMPORT_TRIAL_REQUIRED' using errcode='55000'; end if;
 if q.revoked_at is not null then return; end if;
 update wantiss_import_private.quota_periods set revoked_at=now() where id=q.id;
 insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
 values(auth.uid(),'product_import_trial_revoked','product_import_quota',q.id::text,btrim(p_reason),jsonb_build_object('revoked',false),jsonb_build_object('revoked',true,'business_id',b));
 perform wantiss_import_private.notify_general_business(b,'general_import_allowance','General import allowance','Your trial allowance has been revoked.');
end $$;

-- Draft plan version, idempotent client operation key (stored as the plan ID). Never activates a paid plan.
create function public.wantiss_import_admin_create_plan(p_plan_id uuid,p_plan_code text,p_display_name text,p_price_minor bigint,p_currency text,p_interval_months integer,
 p_import_limit bigint,p_refresh_limit bigint,p_upload_limit bigint,p_bytes_limit bigint,p_attempt_limit bigint,p_concurrency_limit integer,p_max_skus integer,p_max_assets integer,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare existing wantiss_import_private.plan_versions%rowtype; v_version integer;
begin
 perform wantiss_import_private.require_admin('importer.plans.manage','manage');
 perform wantiss_import_private.require_reason(p_reason);
 if p_plan_id is null or p_plan_code is null or p_display_name is null or p_price_minor is null or p_currency is null or p_interval_months is null
   or p_import_limit is null or p_refresh_limit is null or p_upload_limit is null or p_bytes_limit is null or p_attempt_limit is null
   or p_concurrency_limit is null or p_max_skus is null or p_max_assets is null then raise exception 'IMPORT_INVALID_PLAN' using errcode='22023'; end if;
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into existing from wantiss_import_private.plan_versions where id=p_plan_id;
 if found then
   if (existing.plan_code,existing.display_name,existing.price_minor,existing.currency,existing.interval_months,existing.import_limit,existing.refresh_limit,
       existing.upload_limit,existing.upload_bytes_limit,existing.attempt_limit,existing.concurrency_limit,existing.max_skus,existing.max_assets)
      is distinct from (lower(btrim(p_plan_code)),btrim(p_display_name),p_price_minor,upper(btrim(p_currency)),p_interval_months,p_import_limit,p_refresh_limit,
       p_upload_limit,p_bytes_limit,p_attempt_limit,p_concurrency_limit,p_max_skus,p_max_assets)
      then raise exception 'IMPORT_PLAN_REPLAY_CONFLICT' using errcode='22023'; end if;
   return existing.id;
 end if;
 select coalesce(max(version),0)+1 into v_version from wantiss_import_private.plan_versions where plan_code=lower(btrim(p_plan_code));
 insert into wantiss_import_private.plan_versions(id,plan_code,version,display_name,price_minor,currency,interval_months,import_limit,refresh_limit,upload_limit,upload_bytes_limit,attempt_limit,concurrency_limit,max_skus,max_assets,available)
 values(p_plan_id,lower(btrim(p_plan_code)),v_version,btrim(p_display_name),p_price_minor,upper(btrim(p_currency)),p_interval_months,p_import_limit,p_refresh_limit,p_upload_limit,p_bytes_limit,p_attempt_limit,p_concurrency_limit,p_max_skus,p_max_assets,false);
 insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,after_state)
 values(auth.uid(),'product_import_plan_version_created','product_import_plan',p_plan_id::text,btrim(p_reason),(select to_jsonb(p) from wantiss_import_private.plan_versions p where p.id=p_plan_id));
 return p_plan_id;
end $$;

-- Phase 2 can open application intake and configure the cap. Cannot enable extraction or a platform.
create function public.wantiss_import_admin_set_policy(p_applications_enabled boolean,p_max_operation_cost_microusd bigint,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare s wantiss_import_private.settings%rowtype;
begin
 perform wantiss_import_private.require_admin('importer.provider.manage','manage');
 perform wantiss_import_private.require_reason(p_reason);
 if p_applications_enabled is null or p_max_operation_cost_microusd is null or p_max_operation_cost_microusd not between 0 and 1000000000 then
   raise exception 'IMPORT_INVALID_POLICY' using errcode='22023'; end if;
 select * into s from wantiss_import_private.settings where singleton for update;
 if s.applications_enabled=p_applications_enabled and s.max_operation_cost_microusd=p_max_operation_cost_microusd then return; end if;
 update wantiss_import_private.settings set applications_enabled=p_applications_enabled,max_operation_cost_microusd=p_max_operation_cost_microusd,updated_at=now() where singleton;
 insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
 values(auth.uid(),'product_import_policy_updated','product_import_settings','singleton',btrim(p_reason),to_jsonb(s),
 (select to_jsonb(x) from wantiss_import_private.settings x where singleton));
end $$;

create function public.wantiss_import_admin_set_budget(p_kind text,p_period_start date,p_cap_microusd bigint,p_founder_reserve_microusd bigint,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare old wantiss_import_private.provider_budgets%rowtype; d date:=(now() at time zone 'UTC')::date;
begin
 perform wantiss_import_private.require_admin('importer.provider.manage','manage');
 perform wantiss_import_private.require_reason(p_reason);
 if p_kind is null or p_kind not in ('day','month') or p_period_start is null or p_period_start>d+366
   or (p_kind='day' and p_period_start<d) or (p_kind='month' and (extract(day from p_period_start)<>1 or p_period_start<date_trunc('month',d)::date))
   or p_cap_microusd is null or p_cap_microusd not between 0 and 1000000000000
   or p_founder_reserve_microusd is null or p_founder_reserve_microusd not between 0 and p_cap_microusd
   then raise exception 'IMPORT_INVALID_BUDGET' using errcode='22023'; end if;
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into old from wantiss_import_private.provider_budgets where kind=p_kind and period_start=p_period_start for update;
 if found then
   if p_cap_microusd-p_founder_reserve_microusd<old.spent_microusd+old.reserved_microusd then raise exception 'IMPORT_BUDGET_BELOW_USAGE' using errcode='23514'; end if;
   if old.cap_microusd=p_cap_microusd and old.founder_reserve_microusd=p_founder_reserve_microusd then return; end if;
 end if;
 insert into wantiss_import_private.provider_budgets(kind,period_start,cap_microusd,founder_reserve_microusd)
 values(p_kind,p_period_start,p_cap_microusd,p_founder_reserve_microusd)
 on conflict(kind,period_start) do update set cap_microusd=excluded.cap_microusd,founder_reserve_microusd=excluded.founder_reserve_microusd;
 insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
 values(auth.uid(),'product_import_budget_updated','product_import_budget',p_kind||':'||p_period_start::text,btrim(p_reason),
 case when old.kind is null then null else to_jsonb(old) end,(select to_jsonb(x) from wantiss_import_private.provider_budgets x where kind=p_kind and period_start=p_period_start));
end $$;

-- General is activated/deactivated with the existing public activate_feature/deactivate_feature RPCs.
-- Activation alone never grants import approval, quota, or publishing. Recheck active General
-- at application admission and both reservation/successful settlement, but allow failure reconciliation.
create or replace function public.wantiss_import_submit_request(p_business_id uuid,p_request_key uuid,p_platforms text[],
  p_purpose text,p_estimated_monthly_imports integer,p_rights_acknowledged boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare existing wantiss_import_private.access_requests%rowtype; result_id uuid; v_platforms text[];
begin
  if not wantiss_import_private.member_allowed(p_business_id,auth.uid(),true) then raise exception 'IMPORT_OWNER_REQUIRED' using errcode='42501'; end if;
  if not exists(select 1 from public.business_features where business_id=p_business_id and feature='general' and status='active') then raise exception 'IMPORT_GENERAL_NOT_ACTIVE' using errcode='55000'; end if;
  if not exists(select 1 from wantiss_import_private.settings where singleton and applications_enabled) then raise exception 'IMPORT_APPLICATIONS_DISABLED' using errcode='55000'; end if;
  if p_request_key is null or p_platforms is null or cardinality(p_platforms) not between 1 and 2
    or array_position(p_platforms,null) is not null or not p_platforms <@ array['taobao','1688']::text[]
    or p_purpose is null or length(btrim(p_purpose)) not between 10 and 2000
    or p_estimated_monthly_imports is null or p_estimated_monthly_imports not between 1 and 100000
    or p_rights_acknowledged is distinct from true then raise exception 'IMPORT_INVALID_APPLICATION' using errcode='22023'; end if;
  select array_agg(distinct x order by x) into v_platforms from unnest(p_platforms) as x;
  perform 1 from public.businesses where id=p_business_id for update;
  select * into existing from wantiss_import_private.access_requests where business_id=p_business_id and request_key=p_request_key;
  if found then
    if existing.requested_by is distinct from auth.uid() or existing.platforms<>v_platforms or existing.purpose<>btrim(p_purpose)
      or existing.estimated_monthly_imports<>p_estimated_monthly_imports then raise exception 'IMPORT_IDEMPOTENCY_CONFLICT' using errcode='22023'; end if;
    return existing.id;
  end if;
  if exists(select 1 from wantiss_import_private.access where business_id=p_business_id) then raise exception 'IMPORT_ALREADY_REVIEWED' using errcode='55000'; end if;
  if exists(select 1 from wantiss_import_private.access_requests where business_id=p_business_id and status='submitted') then raise exception 'IMPORT_APPLICATION_PENDING' using errcode='55000'; end if;
  insert into wantiss_import_private.access_requests(business_id,requested_by,request_key,platforms,purpose,estimated_monthly_imports,rights_acknowledged)
    values(p_business_id,auth.uid(),p_request_key,v_platforms,btrim(p_purpose),p_estimated_monthly_imports,true) returning id into result_id;
  return result_id;
end $$;

create or replace function wantiss_import_private.reserve(p_business uuid,p_actor uuid,p_operation uuid,p_platform text,
  p_product_id text,p_metric text,p_units bigint,p_bytes bigint,p_cost_cap bigint) returns uuid
language plpgsql set search_path='' as $$
declare s wantiss_import_private.settings%rowtype; a wantiss_import_private.access%rowtype;
  q wantiss_import_private.quota_periods%rowtype; r wantiss_import_private.reservations%rowtype;
  d date:=(now() at time zone 'UTC')::date; m date:=date_trunc('month',now() at time zone 'UTC')::date;
  result_id uuid; budget_count integer;
begin
  if p_operation is null or p_platform is null or p_platform not in ('taobao','1688')
    or p_product_id is null or p_product_id !~ '^[0-9]{1,32}$' or p_metric is null or p_metric not in ('import','refresh','upload')
    or p_units is null or p_units not between 1 and 10000 or p_bytes is null or p_bytes not between 0 and 1000000000000
    or p_cost_cap is null or p_cost_cap not between 0 and 1000000000
    or (p_metric='upload' and (p_bytes=0 or p_cost_cap<>0))
    or (p_metric<>'upload' and (p_units<>1 or p_bytes<>0))
    then raise exception 'IMPORT_INVALID_RESERVATION' using errcode='22023'; end if;
  select * into s from wantiss_import_private.settings where singleton for update;
  select * into a from wantiss_import_private.access where business_id=p_business for update;
  if not wantiss_import_private.member_allowed(p_business,p_actor,false) or a.status is distinct from 'approved'
    or not coalesce(p_platform=any(a.platforms),false) then raise exception 'IMPORT_APPROVAL_REQUIRED' using errcode='42501'; end if;
  if not exists(select 1 from public.business_features where business_id=p_business and feature='general' and status='active') then raise exception 'IMPORT_GENERAL_NOT_ACTIVE' using errcode='55000'; end if;
  if not s.imports_enabled or (p_platform='taobao' and not s.taobao_enabled) or (p_platform='1688' and not s."1688_enabled")
    then raise exception 'IMPORT_DISABLED' using errcode='55000'; end if;
  select * into r from wantiss_import_private.reservations where business_id=p_business and operation_key=p_operation;
  if found then
    if r.requested_by is distinct from p_actor or r.platform<>p_platform or r.source_product_id<>p_product_id
      or r.metric<>p_metric or r.units<>p_units or r.upload_bytes<>p_bytes or r.cost_cap_microusd<>p_cost_cap
      then raise exception 'IMPORT_IDEMPOTENCY_CONFLICT' using errcode='22023'; end if;
    return r.id;
  end if;
  select * into q from wantiss_import_private.quota_periods x where x.business_id=p_business and x.revoked_at is null
    and x.starts_at<=now() and x.ends_at>now() and (x.source='trial' or exists(
      select 1 from wantiss_import_private.subscriptions sub where sub.id=x.subscription_id and sub.state='active'
        and sub.verified_at is not null and sub.period_start<=now() and sub.period_end>now()
        and x.starts_at>=sub.period_start and x.ends_at<=sub.period_end)) for update;
  if not found then raise exception 'IMPORT_ENTITLEMENT_REQUIRED' using errcode='55000'; end if;
  if (select count(*) from wantiss_import_private.reservations where business_id=p_business and state='reserved')>=q.concurrency_limit
    then raise exception 'IMPORT_CONCURRENCY_LIMIT' using errcode='55000'; end if;
  if (p_metric='import' and q.import_used+q.import_reserved+p_units>q.import_limit)
    or (p_metric='refresh' and q.refresh_used+q.refresh_reserved+p_units>q.refresh_limit)
    or (p_metric='upload' and (q.upload_used+q.upload_reserved+p_units>q.upload_limit or q.bytes_used+q.bytes_reserved+p_bytes>q.bytes_limit))
    or q.attempt_used>=q.attempt_limit then raise exception 'IMPORT_QUOTA_EXHAUSTED' using errcode='55000'; end if;
  if p_cost_cap>s.max_operation_cost_microusd then raise exception 'IMPORT_COST_CAP' using errcode='55000'; end if;
  -- Even cache hits require a configured global budget; no missing-row/unlimited fallback.
  perform 1 from wantiss_import_private.provider_budgets where (kind='day' and period_start=d) or (kind='month' and period_start=m) order by kind,period_start for update;
  select count(*) into budget_count from wantiss_import_private.provider_budgets
    where ((kind='day' and period_start=d) or (kind='month' and period_start=m))
      and spent_microusd+reserved_microusd+p_cost_cap<=cap_microusd-founder_reserve_microusd;
  if budget_count<>2 then raise exception 'IMPORT_BUDGET_EXHAUSTED' using errcode='55000'; end if;
  update wantiss_import_private.provider_budgets set reserved_microusd=reserved_microusd+p_cost_cap
    where (kind='day' and period_start=d) or (kind='month' and period_start=m);
  update wantiss_import_private.quota_periods set
    import_reserved=import_reserved+case when p_metric='import' then p_units else 0 end,
    refresh_reserved=refresh_reserved+case when p_metric='refresh' then p_units else 0 end,
    upload_reserved=upload_reserved+case when p_metric='upload' then p_units else 0 end,
    bytes_reserved=bytes_reserved+p_bytes, attempt_used=attempt_used+1 where id=q.id;
  insert into wantiss_import_private.reservations(business_id,quota_period_id,operation_key,requested_by,platform,source_product_id,
    metric,units,upload_bytes,cost_cap_microusd,budget_day,budget_month)
    values(p_business,q.id,p_operation,p_actor,p_platform,p_product_id,p_metric,p_units,p_bytes,p_cost_cap,d,m) returning id into result_id;
  insert into wantiss_import_private.quota_events(reservation_id,event,units,upload_bytes,provider_cost_microusd)
    values(result_id,'reserve',p_units,p_bytes,p_cost_cap);
  return result_id;
end $$;

create or replace function wantiss_import_private.settle(p_reservation uuid,p_success_units bigint,p_success_bytes bigint,p_actual_cost bigint) returns text
language plpgsql set search_path='' as $$
declare r wantiss_import_private.reservations%rowtype; q wantiss_import_private.quota_periods%rowtype; final_state text; updated_count integer;
begin
  if p_success_units is null or p_success_bytes is null or p_actual_cost is null or p_success_units<0 or p_success_bytes<0
    or p_actual_cost not between 0 and 1000000000000 or (p_success_units=0 and p_success_bytes<>0)
    then raise exception 'IMPORT_INVALID_SETTLEMENT' using errcode='22023'; end if;
  perform 1 from wantiss_import_private.settings where singleton for update;
  select * into r from wantiss_import_private.reservations where id=p_reservation;
  if not found then raise exception 'IMPORT_RESERVATION_NOT_FOUND' using errcode='P0002'; end if;
  perform 1 from wantiss_import_private.access where business_id=r.business_id for update;
  select * into q from wantiss_import_private.quota_periods where id=r.quota_period_id for update;
  select * into r from wantiss_import_private.reservations where id=p_reservation for update;
  if r.state<>'reserved' then
    if r.committed_units=p_success_units and r.committed_bytes=p_success_bytes and r.actual_cost_microusd=p_actual_cost then return r.state; end if;
    raise exception 'IMPORT_SETTLEMENT_CONFLICT' using errcode='22023';
  end if;
  if p_success_units>r.units or p_success_bytes>r.upload_bytes or (r.metric='upload' and p_success_units>0 and p_success_bytes=0)
    then raise exception 'IMPORT_SETTLEMENT_EXCEEDS_RESERVATION' using errcode='22023'; end if;
  if p_success_units>0 and (not wantiss_import_private.member_allowed(r.business_id,r.requested_by,false)
    or not exists(select 1 from wantiss_import_private.access a where a.business_id=r.business_id and a.status='approved' and r.platform=any(a.platforms))
    or not exists(select 1 from public.business_features where business_id=r.business_id and feature='general' and status='active')
    or q.revoked_at is not null or q.ends_at<=now() or not exists(select 1 from wantiss_import_private.settings s where s.singleton and s.imports_enabled and ((r.platform='taobao' and s.taobao_enabled) or (r.platform='1688' and s."1688_enabled"))) or (q.source='subscription' and not exists(select 1 from wantiss_import_private.subscriptions sub
      where sub.id=q.subscription_id and sub.state='active' and sub.verified_at is not null and sub.period_start<=now() and sub.period_end>now() and q.starts_at>=sub.period_start and q.ends_at<=sub.period_end)))
    then raise exception 'IMPORT_COMPLETION_NOT_AUTHORIZED' using errcode='42501'; end if;
  final_state:=case when p_success_units>0 then 'committed' else 'released' end;
  update wantiss_import_private.provider_budgets set reserved_microusd=reserved_microusd-r.cost_cap_microusd,spent_microusd=spent_microusd+p_actual_cost
    where (kind='day' and period_start=r.budget_day) or (kind='month' and period_start=r.budget_month);
  get diagnostics updated_count=row_count;
  if updated_count<>2 then raise exception 'IMPORT_BUDGET_RECONCILIATION_REQUIRED' using errcode='55000'; end if;
  update wantiss_import_private.quota_periods set
    import_reserved=import_reserved-case when r.metric='import' then r.units else 0 end,
    import_used=import_used+case when r.metric='import' then p_success_units else 0 end,
    refresh_reserved=refresh_reserved-case when r.metric='refresh' then r.units else 0 end,
    refresh_used=refresh_used+case when r.metric='refresh' then p_success_units else 0 end,
    upload_reserved=upload_reserved-case when r.metric='upload' then r.units else 0 end,
    upload_used=upload_used+case when r.metric='upload' then p_success_units else 0 end,
    bytes_reserved=bytes_reserved-r.upload_bytes,bytes_used=bytes_used+p_success_bytes where id=q.id;
  update wantiss_import_private.reservations set state=final_state,committed_units=p_success_units,committed_bytes=p_success_bytes,
    actual_cost_microusd=p_actual_cost,settled_at=now() where id=r.id;
  insert into wantiss_import_private.quota_events(reservation_id,event,units,upload_bytes,provider_cost_microusd)
    values(r.id,case when final_state='committed' then 'commit' else 'release' end,p_success_units,p_success_bytes,p_actual_cost);
  if p_actual_cost>r.cost_cap_microusd then update wantiss_import_private.settings set imports_enabled=false,updated_at=now() where singleton; end if;
  return final_state;
end $$;

-- Revoke default execution on every new helper. Explicit scoped RPC grants only.
revoke all on all functions in schema wantiss_import_private from public,anon,authenticated,service_role;
do $$
declare p record;
begin
  for p in select x.oid::regprocedure as sig from pg_proc x join pg_namespace n on n.oid=x.pronamespace
    where n.nspname='public' and x.proname in ('wantiss_import_admin_list','wantiss_import_admin_grant_trial','wantiss_import_admin_adjust_trial',
      'wantiss_import_admin_revoke_trial','wantiss_import_admin_create_plan','wantiss_import_admin_set_policy','wantiss_import_admin_set_budget') loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',p.sig);
    execute format('grant execute on function %s to authenticated',p.sig);
  end loop;
end $$;
