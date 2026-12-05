-- Run only in the isolated fixture database, after applying the exact candidate SQL.
\set ON_ERROR_STOP on
begin;
do $$begin
 if (select count(*) from wantiss_discovery_private.ref_work)<>2 or (select count(*) from wantiss_discovery_private.scope_work)<>1 then raise exception 'bootstrap counts';end if;
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or (select count(*) from wantiss_discovery_private.source_adapters)<>2 or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'gated start';end if;
end$$;
select 'PASS 1 bounded initial capture; no candidates or enabled adapters';
set local role authenticated;
insert into public.goodies_products(id,business_id,review_status,is_available) values ('10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002','approved',true);
reset role;
do $$begin if exists(select 1 from wantiss_discovery_private.ref_work where source_id='10000000-0000-4000-8000-000000000003') then raise exception 'pending insertion captured';end if;end$$;
select 'PASS 2 final BEFORE guard state controls capture';
-- Admin publication is represented by an already-authorized source update in fixture.
update public.goodies_products set review_status='approved',is_available=true where id='10000000-0000-4000-8000-000000000003';
do $$begin if not exists(select 1 from wantiss_discovery_private.ref_work where kind='product' and source_id='10000000-0000-4000-8000-000000000003' and dirty and claim_token is null) then raise exception 'approved transition absent';end if;end$$;
select 'PASS 3 approved+available transition captured';
create temp table previous_token as select token from wantiss_discovery_private.ref_work where source_id='10000000-0000-4000-8000-000000000003';
update public.goodies_products set price=2 where id='10000000-0000-4000-8000-000000000003';
do $$begin if (select token from wantiss_discovery_private.ref_work where source_id='10000000-0000-4000-8000-000000000003')<>(select token from previous_token) then raise exception 'nonpublication update captured prematurely';end if;end$$;
select 'PASS 4 normal listing updates reserved for 5.5';
update public.goodies_products set is_available=false where id='10000000-0000-4000-8000-000000000003';
update public.goodies_products set is_available=true where id='10000000-0000-4000-8000-000000000003';
do $$begin if (select count(*) from wantiss_discovery_private.ref_work where source_id='10000000-0000-4000-8000-000000000003')<>1 or (select token from wantiss_discovery_private.ref_work where source_id='10000000-0000-4000-8000-000000000003')=(select token from previous_token) then raise exception 'republish did not coalesce';end if;end$$;
select 'PASS 5 repeated publication coalesces with new generation';
set local role authenticated;
update public.goodies_store_schedules set is_live=true where business_id='20000000-0000-4000-8000-000000000002';
reset role;
do $$begin if not exists(select 1 from wantiss_discovery_private.ref_work where kind='merchant' and source_id='20000000-0000-4000-8000-000000000002') or not exists(select 1 from wantiss_discovery_private.scope_work w join wantiss_discovery_private.scope_revision r using(scope_type,scope_id) where w.scope_id='20000000-0000-4000-8000-000000000002' and w.token=r.token and w.dirty) then raise exception 'store publication scope';end if;end$$;
select 'PASS 6 source store publication enqueues merchant and dependency scope under ordinary source writer';
create temp table previous_scope as select token from wantiss_discovery_private.scope_work where scope_id='20000000-0000-4000-8000-000000000002';
set local role authenticated;
update public.business_features set status='active' where business_id='20000000-0000-4000-8000-000000000002';
insert into public.business_features values ('20000000-0000-4000-8000-000000000003','stayz','active');
reset role;
do $$begin if (select token from wantiss_discovery_private.scope_work where scope_id='20000000-0000-4000-8000-000000000002')=(select token from previous_scope) or exists(select 1 from wantiss_discovery_private.scope_work where scope_id='20000000-0000-4000-8000-000000000003') then raise exception 'activation scope';end if;end$$;
select 'PASS 7 activation refreshes scope; unrelated feature ignored';
savepoint capture_rollback;
update public.goodies_products set review_status='approved',is_available=true where id='10000000-0000-4000-8000-000000000002';
rollback to capture_rollback;
do $$begin if exists(select 1 from wantiss_discovery_private.ref_work where source_id='10000000-0000-4000-8000-000000000002') or (select review_status from public.goodies_products where id='10000000-0000-4000-8000-000000000002')<>'pending' then raise exception 'rollback leaked';end if;end$$;
select 'PASS 8 source rollback also rolls back publication notification';
-- A queue failure must abort the source statement rather than silently lose work.
savepoint queue_failure;
alter table wantiss_discovery_private.ref_work add constraint fixture_forced_failure check(source_id<>'10000000-0000-4000-8000-000000000002');
do $$begin
 begin update public.goodies_products set review_status='approved',is_available=true where id='10000000-0000-4000-8000-000000000002';raise exception 'unexpected success';
 exception when check_violation then null;end;
 if (select review_status from public.goodies_products where id='10000000-0000-4000-8000-000000000002')<>'pending' then raise exception 'source change escaped queue failure';end if;
end$$;
rollback to queue_failure;
select 'PASS 9 failed enqueue aborts source update';
do $$declare r text;begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_schema_privilege(r,'wantiss_discovery_private','USAGE') then raise exception 'schema accessible %',r;end if;
  if has_table_privilege(r,'wantiss_discovery_private.ref_work','SELECT,INSERT,UPDATE,DELETE') then raise exception 'table accessible %',r;end if;
  if has_function_privilege(r,'wantiss_discovery_private.enqueue_goodies_publication(text,uuid)','EXECUTE') then raise exception 'function accessible %',r;end if;
  execute format('set local role %I',r);
  begin perform * from wantiss_discovery_private.ref_work;raise exception 'unexpected table access';exception when insufficient_privilege then null;end;
  begin perform wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');raise exception 'unexpected function access';exception when insufficient_privilege then null;end;
  reset role;
 end loop;
end$$;
select 'PASS 10 actual SQL client role denial (including service_role)';
create temp table fake_source(id uuid,review_status text,is_available boolean);
create trigger fake_capture after insert on fake_source for each row execute function wantiss_discovery_private.capture_goodies_product_publication();
do $$begin begin insert into fake_source values(gen_random_uuid(),'approved',true);raise exception 'unexpected fake trigger success';exception when insufficient_privilege then null;end;end$$;
select 'PASS 11 trigger rejects another source table';
do $$begin
 if exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) then raise exception 'provider activated';end if;
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r' and c.relrowsecurity)<>8 then raise exception 'RLS mismatch';end if;
end$$;
select 'PASS 12 all eight tables RLS enabled and no public candidate';
rollback;
do $$begin if (select count(*) from wantiss_discovery_private.ref_work)<>2 or (select count(*) from wantiss_discovery_private.scope_work)<>1 then raise exception 'fixture transaction rollback residue';end if;end$$;
select 'PASS 13 fixture transaction rollback preserved initial capture only';
