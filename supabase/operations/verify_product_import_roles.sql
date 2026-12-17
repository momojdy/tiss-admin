-- Real database role checks; no test rows or persistent changes.
begin;
set local role authenticated;
do $$
begin
  begin perform 1 from wantiss_import_private.access;
    raise exception 'Authenticated role read private importer access';
  exception when insufficient_privilege then null; end;
  begin perform public.wantiss_import_get_access(gen_random_uuid());
    raise exception 'Unauthorized authenticated access';
  exception when insufficient_privilege then null; end;
  begin perform wantiss_import_private.reserve(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'taobao','123','import',1,0,0);
    raise exception 'Authenticated role executed internal reservation';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform public.wantiss_import_get_access(gen_random_uuid());
    raise exception 'Anonymous access to importer status RPC';
  exception when insufficient_privilege then null; end;
  begin perform 1 from wantiss_import_private.quota_periods;
    raise exception 'Anonymous private quota access';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select true as real_role_assertions_passed;
