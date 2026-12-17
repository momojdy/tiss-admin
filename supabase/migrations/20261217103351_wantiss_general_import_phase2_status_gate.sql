-- Phase 2: reported capability must also honor the General activation gate.
create or replace function public.wantiss_import_get_access(p_business_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a wantiss_import_private.access%rowtype; r wantiss_import_private.access_requests%rowtype;
  s wantiss_import_private.settings%rowtype; q wantiss_import_private.quota_periods%rowtype; eligible boolean;
begin
  if not wantiss_import_private.member_allowed(p_business_id,auth.uid(),false) then
    raise exception 'IMPORT_NOT_AUTHORIZED' using errcode='42501';
  end if;
  select * into s from wantiss_import_private.settings where singleton;
  select * into a from wantiss_import_private.access where business_id=p_business_id;
  select * into r from wantiss_import_private.access_requests where business_id=p_business_id order by created_at desc,id desc limit 1;
  select * into q from wantiss_import_private.quota_periods x where x.business_id=p_business_id and x.revoked_at is null
    and x.starts_at<=now() and x.ends_at>now() and (x.source='trial' or exists(
      select 1 from wantiss_import_private.subscriptions sub where sub.id=x.subscription_id and sub.state='active'
        and sub.verified_at is not null and sub.period_start<=now() and sub.period_end>now()
        and x.starts_at>=sub.period_start and x.ends_at<=sub.period_end));
  eligible:=coalesce(exists(select 1 from public.business_features where business_id=p_business_id and feature='general' and status='active') and a.status='approved' and q.id is not null and s.imports_enabled and (('taobao'=any(a.platforms) and s.taobao_enabled) or ('1688'=any(a.platforms) and s."1688_enabled")),false);
  return jsonb_build_object('applications_enabled',s.applications_enabled,'imports_enabled',s.imports_enabled,
    'access_status',coalesce(a.status,'not_approved'),'platforms',coalesce(a.platforms,array[]::text[]),
    'request_id',r.id,'request_status',coalesce(r.status,'not_requested'),'decision_reason',r.decision_reason,
    'entitlement_active',coalesce(a.status='approved' and q.id is not null,false),
    'capability_enabled',eligible,'quota',case when q.id is null then null else jsonb_build_object(
      'period_end',q.ends_at,'source',q.source,'imports_remaining',q.import_limit-q.import_used-q.import_reserved,
      'refreshes_remaining',q.refresh_limit-q.refresh_used-q.refresh_reserved,
      'uploads_remaining',q.upload_limit-q.upload_used-q.upload_reserved,
      'bytes_remaining',q.bytes_limit-q.bytes_used-q.bytes_reserved,
      'attempts_remaining',q.attempt_limit-q.attempt_used) end);
end $$;

