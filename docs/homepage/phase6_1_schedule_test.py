"""Emit a rollback-only disposable PostgreSQL regression for the exact pilot tick.
Never execute the emitted SQL on the primary project. pg_cron registration and
timing are verified separately against the actual scheduled job, not mocked here.
"""
from pathlib import Path

root = Path(__file__).resolve().parent
source = (root / "phase6_1_ph_acceptance_schedule.sql").read_text()
tick = source.split("v_cmd:=format($job$\n", 1)[1].split("\n$job$,", 1)[0]
assert tick.count("%L") == 5 and tick.startswith("do $tick$")
print(r"""
\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claims','{}',true);
-- The disposable database does not load pg_cron. Stub only self-unschedule.
create schema cron;
create table cron.job(jobname text primary key);
create function cron.unschedule(p_name text) returns boolean language plpgsql as $stub$
begin delete from cron.job where jobname=p_name; return found;end$stub$;
insert into cron.job values('wantiss-goodies-6-1-ph-restricted-acceptance');
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000103','goodies','30000000-0000-4000-8000-000000000001',103,'internal_preview','normal',true,false,false,1,now(),now()+interval '1 hour','fixture','fixture','schedule fixture');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000103');
insert into wantiss_discovery_private.goodies_preview_sources values('70000000-0000-4000-8000-000000000103','20000000-0000-4000-8000-000000000001');
insert into wantiss_discovery_private.goodies_preview_audience(revision,account_id,session_id,expires_at)
values('70000000-0000-4000-8000-000000000103','80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001',now()+interval '30 minutes');
insert into wantiss_discovery_private.goodies_preview_session_mode(session_id,account_id,mode,expires_at)
values('81000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','buyer',now()+interval '20 minutes');
update wantiss_discovery_private.source_adapters set enabled=true where feature='goodies';
select wantiss_discovery_private.enqueue_goodies_publication('merchant','20000000-0000-4000-8000-000000000002');
insert into wantiss_discovery_private.feed_cursors(token,account_id,session_id,market_id,context_revision,generation,after_kind,after_source,expires_at)
values
('91000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',repeat('a',64),gen_random_uuid(),'merchant','20000000-0000-4000-8000-000000000001',now()-interval '1 minute'),
('91000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001',repeat('a',64),gen_random_uuid(),'merchant','20000000-0000-4000-8000-000000000001',now()-interval '1 minute'),
('91000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',repeat('a',64),gen_random_uuid(),'merchant','20000000-0000-4000-8000-000000000001',now()+interval '1 hour');
create function pg_temp.pilot_tick(p_rev uuid) returns void language plpgsql as $run$
declare p_end timestamptz;
begin
 select effective_until into strict p_end from wantiss_discovery_private.feature_release_revisions where revision=p_rev;
 execute format($body$
""")
print(tick)
print(r"""
$body$,'30000000-0000-4000-8000-000000000001',p_rev,'20000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001',p_end);
end$run$;
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');
do $assert$begin
 if (select count(*) from wantiss_discovery_private.candidates where feature='goodies' and release_revision='70000000-0000-4000-8000-000000000103' and merchant_source_id='20000000-0000-4000-8000-000000000001')<>2 then raise exception 'Scoped projection missing';end if;
 if exists(select 1 from wantiss_discovery_private.ref_work where source_id='20000000-0000-4000-8000-000000000002' and (attempts<>0 or not dirty or claim_token is not null)) then raise exception 'Foreign queue changed';end if;
 if exists(select 1 from wantiss_discovery_private.feed_cursors where token='91000000-0000-4000-8000-000000000001') or (select count(*) from wantiss_discovery_private.feed_cursors where token in ('91000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000003'))<>2 then raise exception 'Scoped cursor prune failed';end if;
 if exists(select 1 from public.wantiss_shopping_markets m cross join (values ('discover'),('search'),('viewMedia')) v(cap) cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,v.cap) d where m.is_listed and d.allowed) then raise exception 'Public gate opened';end if;
end$assert$;
select 'PASS 6.1-schedule-1 exact tick projects scoped data and prunes only expired enrolled cursors';
savepoint vendor_availability;
update public.goodies_products set is_available=false,updated_at=now()
where id='10000000-0000-4000-8000-000000000001';
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');
do $assert$begin
 if exists(select 1 from wantiss_discovery_private.candidates where feature='goodies' and source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'))
 or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') and (dirty or last_error_code is not null))
 then raise exception 'Vendor withdrawal did not complete for the empty merchant and product';end if;
end$assert$;
create temp table withdrawn_refs as
select kind,source_id,token,completed_at from wantiss_discovery_private.ref_work where feature='goodies'
and source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');
do $assert$begin
 if exists(select 1 from withdrawn_refs old left join wantiss_discovery_private.ref_work w on w.feature='goodies' and (w.kind,w.source_id)=(old.kind,old.source_id)
 where w.token is distinct from old.token or w.completed_at is distinct from old.completed_at or w.dirty)
 then raise exception 'Repeated tick requeued a completed withdrawal';end if;
end$assert$;
update public.goodies_products set is_available=true,updated_at=now()
where id='10000000-0000-4000-8000-000000000001';
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');
do $assert$begin
 if (select count(*) from wantiss_discovery_private.candidates c where c.feature='goodies'
 and c.source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001')
 and wantiss_discovery_private.goodies_candidate_is_current(c.kind,c.source_id::uuid))<>2
 then raise exception 'Vendor restored the product without recovering both current candidates';end if;
end$assert$;
rollback to vendor_availability;
release vendor_availability;
select 'PASS 6.1 vendor availability withdraws both candidates, idles while empty, and restores both';
create temp table prior_index as select source_id,indexed_at from wantiss_discovery_private.candidates;
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');
do $assert$begin
 if exists(select 1 from prior_index p join wantiss_discovery_private.candidates c using(source_id) where p.indexed_at is distinct from c.indexed_at) then raise exception 'Duplicate work';end if;
end$assert$;
select 'PASS 6.1-schedule-2 repeated exact tick is a no-op';
update wantiss_discovery_private.goodies_preview_session_mode set mode='business';
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');
do $assert$begin
 if not exists(select 1 from wantiss_discovery_private.ref_work where kind='product' and source_id='10000000-0000-4000-8000-000000000001' and dirty) then raise exception 'Business mode processed buyer work';end if;
end$assert$;
update wantiss_discovery_private.goodies_preview_session_mode set mode='buyer';
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');
do $assert$begin
 if exists(select 1 from wantiss_discovery_private.ref_work where kind='product' and source_id='10000000-0000-4000-8000-000000000001' and dirty) then raise exception 'Restored buyer did not process work';end if;
end$assert$;
select 'PASS 6.1-schedule-3 business mode pauses work, restored buyer resumes';
savepoint revoked_source;
delete from wantiss_discovery_private.goodies_preview_sources where revision='70000000-0000-4000-8000-000000000103';
do $assert$begin
 begin perform pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');raise exception 'Expected scope refusal';exception when raise_exception then if sqlerrm<>'Restricted scope/public gate changed' then raise;end if;end;
end$assert$;
rollback to revoked_source;
release savepoint revoked_source;
select 'PASS 6.1-schedule-4 exact tick rejects changed source scope';
-- Append an expired revision; the old tick must unschedule but must not
-- disable adapters for a new revision. Then test the exact expired revision.
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000104','goodies','30000000-0000-4000-8000-000000000001',104,'internal_preview','normal',true,false,false,1,now()-interval '2 hours',now()-interval '1 hour','fixture','fixture','expired schedule fixture');
update wantiss_discovery_private.feature_release_current set revision='70000000-0000-4000-8000-000000000104';
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000103');
do $assert$begin
 if exists(select 1 from cron.job) or (select count(*) from wantiss_discovery_private.source_adapters where enabled)<>2 then raise exception 'Old job affected successor';end if;
end$assert$;
insert into cron.job values('wantiss-goodies-6-1-ph-restricted-acceptance');
select pg_temp.pilot_tick('70000000-0000-4000-8000-000000000104');
do $assert$begin
 if exists(select 1 from cron.job) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) then raise exception 'Expired sole policy did not close';end if;
end$assert$;
select 'PASS 6.1-schedule-5 changed revision self-unschedules and exact expired sole revision disables pilot adapters';
insert into wantiss_discovery_private.goodies_preview_sources
values ('70000000-0000-4000-8000-000000000104','20000000-0000-4000-8000-000000000001');
select set_config('wantiss.internal_pilot_deadline', (now()-interval '1 hour')::text, true);
""")
print((root / "phase6_1_expiry_verify.sql").read_text())
print(r"""
rollback;
do $assert$begin
 if exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.feature_release_current) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode) or to_regclass('cron.job') is not null then raise exception 'Schedule fixture residue';end if;
end$assert$;
select 'PASS 6.1-schedule-6 all scheduler fixtures roll back';
""")
