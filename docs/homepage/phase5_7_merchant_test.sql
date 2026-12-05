\set ON_ERROR_STOP on
begin;
create function pg_temp.check_gate(p_allowed boolean,p_reason text) returns void language plpgsql as $$
declare e record;
begin select * into strict e from wantiss_discovery_private.goodies_merchant_eligibility('20000000-0000-4000-8000-000000000001');
 if e.eligible is distinct from p_allowed or e.reason is distinct from p_reason then raise exception 'gate expected %/% got %/%',p_allowed,p_reason,e.eligible,e.reason;end if;
end$$;
select pg_temp.check_gate(true,null);
do $$declare e record;begin select * into strict e from wantiss_discovery_private.goodies_merchant_eligibility(gen_random_uuid());if e.eligible or e.reason<>'BUSINESS_MISSING' then raise exception 'unknown business passed';end if;end$$;
select 'PASS 1 current authority and missing merchant';
do $$declare v text;begin foreach v in array array['setup','pending','action','verified'] loop
 update public.businesses set verification=v where id='20000000-0000-4000-8000-000000000001';perform pg_temp.check_gate(true,null);
 end loop;
 update public.businesses set verification='restricted' where id='20000000-0000-4000-8000-000000000001';perform pg_temp.check_gate(false,'BUSINESS_RESTRICTED');
 update public.businesses set verification='pending' where id='20000000-0000-4000-8000-000000000001';perform pg_temp.check_gate(true,null);
end$$;
select 'PASS 2 all five real verification states match existing domain admission; payout and generic live false not added as gates';
do $$declare v text;begin foreach v in array array['setup','paused','restricted'] loop
 update public.business_features set status=v where feature='goodies' and business_id='20000000-0000-4000-8000-000000000001';perform pg_temp.check_gate(false,'FEATURE_INACTIVE');
 end loop;
 update public.business_features set status='active' where feature='goodies' and business_id='20000000-0000-4000-8000-000000000001';perform pg_temp.check_gate(true,null);
end$$;
select 'PASS 3 activation states enforced';
update public.goodies_store_schedules set is_live=false where business_id='20000000-0000-4000-8000-000000000001';
select pg_temp.check_gate(false,'STORE_NOT_LIVE');
update public.goodies_store_schedules set is_live=true where business_id='20000000-0000-4000-8000-000000000001';
select pg_temp.check_gate(true,null);
select 'PASS 4 store publication authority';
insert into public.wantiss_admin_account_restrictions(target_user_id,kind,scope,starts_at,ends_at) values
('40000000-0000-4000-8000-000000000001','Suspension','GoodiesCustomer',now()-interval '1 day',null),
('40000000-0000-4000-8000-000000000003','Ban','all',now()-interval '1 day',null);
select pg_temp.check_gate(true,null);
select 'PASS 5 customer-only and nonmanager restriction do not block merchant';
insert into public.wantiss_admin_account_restrictions(target_user_id,kind,scope,starts_at,ends_at) values
('40000000-0000-4000-8000-000000000001','Suspension','all',now(),now()+interval '1 day');
select pg_temp.check_gate(false,'MERCHANT_BLOCKED');
select 'PASS 6 owner all-scope restriction starts inclusively';
insert into public.wantiss_admin_account_restrictions(target_user_id,kind,scope,starts_at,ends_at) values
('40000000-0000-4000-8000-000000000002','Ban','GoodiesMerchant',now()-interval '1 day',null);
update public.wantiss_admin_account_restrictions set status='lifted' where target_user_id='40000000-0000-4000-8000-000000000001' and scope='all';
select pg_temp.check_gate(false,'MERCHANT_BLOCKED');
update public.wantiss_admin_account_restrictions set status='lifted' where target_user_id='40000000-0000-4000-8000-000000000002';
select pg_temp.check_gate(true,null);
select 'PASS 7 admin restriction blocks even when owner unrestricted; lift respects other restrictions';
insert into public.wantiss_admin_account_restrictions(target_user_id,kind,scope,starts_at,ends_at) values
('40000000-0000-4000-8000-000000000001','Suspension','all',now()-interval '1 day',now()),
('40000000-0000-4000-8000-000000000001','Suspension','GoodiesMerchant',now()+interval '1 hour',now()+interval '2 hours');
select pg_temp.check_gate(true,null);
do $$declare e record;begin select * into strict e from wantiss_discovery_private.goodies_merchant_eligibility('20000000-0000-4000-8000-000000000001');if e.next_recheck_at is distinct from now()+interval '1 hour' then raise exception 'future boundary missing';end if;end$$;
select 'PASS 8 expired restriction excludes end instant; future start caps validity';
-- Existing active restriction on staff becomes relevant when role becomes admin.
create temp table prior_scope as select token from wantiss_discovery_private.scope_revision where scope_id='20000000-0000-4000-8000-000000000001';
set local role authenticated;
update public.business_members set role='admin' where user_id='40000000-0000-4000-8000-000000000003';
reset role;
select pg_temp.check_gate(false,'MERCHANT_BLOCKED');
do $$begin if (select token from wantiss_discovery_private.scope_revision where scope_id='20000000-0000-4000-8000-000000000001')=(select token from prior_scope) then raise exception 'membership epoch not invalidated';end if;end$$;
select 'PASS 9 promotion to manager invalidates scope and applies existing restriction';
delete from public.business_members where user_id='40000000-0000-4000-8000-000000000003';
select pg_temp.check_gate(true,null);
select 'PASS 10 manager removal restores eligibility if other source checks pass';
truncate prior_scope;insert into prior_scope select token from wantiss_discovery_private.scope_revision where scope_id='20000000-0000-4000-8000-000000000001';
update public.business_members set role=role where user_id='40000000-0000-4000-8000-000000000001';
do $$begin if (select token from wantiss_discovery_private.scope_revision where scope_id='20000000-0000-4000-8000-000000000001')<>(select token from prior_scope) then raise exception 'no-op scope changed';end if;end$$;
savepoint member_rollback;
update public.business_members set role='staff' where user_id='40000000-0000-4000-8000-000000000001';
rollback to member_rollback;
do $$begin if (select token from wantiss_discovery_private.scope_revision where scope_id='20000000-0000-4000-8000-000000000001')<>(select token from prior_scope) then raise exception 'scope rollback failed';end if;end$$;
select 'PASS 11 no-op membership and rollback preserve scope';
-- Enable only inside disposable transaction. Create synthetic candidate and real claim.
update wantiss_discovery_private.source_adapters set enabled=true;
create temp table claims as select * from wantiss_discovery_private.claim_goodies_refs(50,120);
create temp table rev as select * from wantiss_discovery_private.goodies_ref_revision('product','10000000-0000-4000-8000-000000000001');
do $$declare w record;r record;begin select * into strict w from claims where kind='product';select * into strict r from rev;
 if not wantiss_discovery_private.lock_current_goodies_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision) then raise exception 'current claim rejected';end if;
end$$;
insert into public.wantiss_admin_account_restrictions(target_user_id,kind,scope,starts_at,ends_at) values('40000000-0000-4000-8000-000000000001','Ban','all',now(),null);
do $$declare w record;r record;begin select * into strict w from claims where kind='product';select * into strict r from rev;
 if wantiss_discovery_private.lock_current_goodies_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision) or wantiss_discovery_private.finish_goodies_withdrawal(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'blocked claim admitted or transient block classified deleted';end if;
 if not wantiss_discovery_private.retry_goodies_ref(w.kind,w.source_id::uuid,w.token,w.claim_token,'MERCHANT_BLOCKED',1) then raise exception 'blocked retry failed';end if;
end$$;
select 'PASS 12 merchant block denies positive claim, is not definitive absence, keeps retry dirty';
update public.wantiss_admin_account_restrictions set status='lifted' where kind='Ban' and target_user_id='40000000-0000-4000-8000-000000000001';
do $$declare r record;w record;begin
 select * into strict r from wantiss_discovery_private.goodies_ref_revision('product','10000000-0000-4000-8000-000000000001');
 update wantiss_discovery_private.ref_work set dirty=false,claim_token=null,lease_until=null,completed_at=clock_timestamp() where kind='product' returning * into w;
 insert into wantiss_discovery_private.candidates(feature,kind,source_id,ref_token,adapter_version,source_revision,source_updated_at,search_title,merchant_source_id) values('goodies','product',w.source_id,w.token,1,r.source_revision,clock_timestamp(),'Synthetic',r.business_id::text);
 insert into wantiss_discovery_private.candidate_scopes values('goodies','product',w.source_id,'goodiesMerchant',r.business_id::text,r.scope_token);
 if not wantiss_discovery_private.goodies_candidate_is_current('product',w.source_id::uuid) then raise exception 'fixture candidate gate failed';end if;
end$$;
insert into public.wantiss_admin_account_restrictions(target_user_id,kind,scope,starts_at,ends_at) values('40000000-0000-4000-8000-000000000002','Suspension','all',now(),now()+interval '1 day');
do $$begin if wantiss_discovery_private.goodies_candidate_is_current('product','10000000-0000-4000-8000-000000000001') or not exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'temporary block must hide not erase';end if;end$$;
update public.wantiss_admin_account_restrictions set status='lifted' where target_user_id='40000000-0000-4000-8000-000000000002';
do $$begin if not wantiss_discovery_private.goodies_candidate_is_current('product','10000000-0000-4000-8000-000000000001') then raise exception 'lift did not restore current candidate';end if;end$$;
select 'PASS 13 live restriction check suppresses current candidate without fanout or destructive purge; lift restores only current candidate';
-- Existing store offline stays offline after restriction lift.
update public.goodies_store_schedules set is_live=false where business_id='20000000-0000-4000-8000-000000000001';
select pg_temp.check_gate(false,'STORE_NOT_LIVE');
select 'PASS 14 no automatic store reopening';
-- Restricted source visibility must not be treated as eligibility.
create role fixture_merchant_limited nologin;
grant usage on schema public,wantiss_discovery_private to fixture_merchant_limited;
grant select on public.businesses,public.business_features,public.goodies_store_schedules,public.business_members,public.wantiss_admin_account_restrictions to fixture_merchant_limited;
grant execute on function wantiss_discovery_private.goodies_merchant_eligibility(uuid) to fixture_merchant_limited;
alter table public.wantiss_admin_account_restrictions enable row level security;
set local role fixture_merchant_limited;
do $$begin begin perform * from wantiss_discovery_private.goodies_merchant_eligibility('20000000-0000-4000-8000-000000000001');raise exception 'hidden restrictions treated as eligible';exception when insufficient_privilege then null;end;end$$;
reset role;
alter table public.wantiss_admin_account_restrictions disable row level security;
select 'PASS 15 RLS-restricted visibility fails closed';
do $$declare r text;begin foreach r in array array['anon','authenticated','service_role'] loop
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' and has_function_privilege(r,p.oid,'EXECUTE')) then raise exception 'unexpected grant %',r;end if;
 execute format('set local role %I',r);begin perform * from wantiss_discovery_private.goodies_merchant_eligibility(gen_random_uuid());raise exception 'unexpected access';exception when insufficient_privilege then null;end;reset role;
end loop;end$$;
select 'PASS 16 direct client role denial';
rollback;
do $$begin if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from public.wantiss_admin_account_restrictions) then raise exception 'fixture residue';end if;end$$;
select 'PASS 17 fixture rollback restores gated baseline';
