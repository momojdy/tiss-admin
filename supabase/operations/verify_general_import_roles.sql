-- No persistent changes. Test actual client database roles without a user JWT.
begin;
set local role authenticated;
do $$
begin
  begin perform public.wantiss_import_admin_list('requests','all','',0,25);
    raise exception 'Unauthenticated identity could list import applications';
  exception when insufficient_privilege then null; end;
  begin perform 1 from wantiss_import_private.access_requests;
    raise exception 'Authenticated DB role could read private applications';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform public.wantiss_import_admin_list('requests','all','',0,25);
    raise exception 'Anonymous role could list import applications';
  exception when insufficient_privilege then null; end;
  begin perform 1 from wantiss_import_private.quota_periods;
    raise exception 'Anonymous role could read private quotas';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select true as phase2_real_role_assertions_passed;
