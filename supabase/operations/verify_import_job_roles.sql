-- Actual client/service database roles; no data or persistent changes.
begin;
set local role authenticated;
do $$
begin
 begin perform public.wantiss_import_worker_claim(); raise exception 'Authenticated role invoked worker'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_admin_jobs(); raise exception 'No JWT read admin jobs'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_list_jobs(gen_random_uuid()); raise exception 'No JWT read jobs'; exception when insufficient_privilege then null; end;
 begin perform 1 from wantiss_import_private.source_snapshots; raise exception 'Authenticated raw snapshot read'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
 begin perform public.wantiss_import_start_job(gen_random_uuid(),gen_random_uuid(),'taobao','123'); raise exception 'Anon submitted job'; exception when insufficient_privilege then null; end;
 begin perform public.wantiss_import_worker_claim(); raise exception 'Anon worker claim'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
do $$
begin
 if public.wantiss_import_worker_claim() is not null then raise exception 'Job exists before rollout'; end if;
 begin perform 1 from wantiss_import_private.source_snapshots; raise exception 'Direct service access to private snapshot'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select true as phase3_real_role_assertions_passed;
