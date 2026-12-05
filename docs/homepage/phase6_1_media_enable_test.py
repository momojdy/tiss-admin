"""Emit disposable regression of the exact reviewed media-successor operator."""
from pathlib import Path
import contextlib
import io
import runpy

root = Path(__file__).resolve().parent
buffer = io.StringIO()
with contextlib.redirect_stdout(buffer):
    runpy.run_path(str(root / 'phase6_1_media_receipt_test.py'))
setup = buffer.getvalue().split('create function pg_temp.record_receipt', 1)[0]
print("select pg_sleep(case when extract(second from clock_timestamp())>=50 then 61-extract(second from clock_timestamp()) else 0 end);")
print(setup)
print(r"""
create schema cron;
create table cron.job(jobid bigint primary key,jobname text,active boolean,schedule text,command text);
create function cron.alter_job(job_id bigint,schedule text default null,command text default null,database text default null,username text default null,active boolean default null) returns void language plpgsql as $stub$
begin update cron.job j set command=alter_job.command where j.jobid=alter_job.job_id;end$stub$;
insert into cron.job values(18,'wantiss-goodies-6-1-ph-restricted-acceptance',true,'* * * * *','revision ''70000000-0000-4000-8000-000000000105''');
select set_config('wantiss.internal_media_expected_end',(select effective_until::text from wantiss_discovery_private.feature_release_revisions where revision='70000000-0000-4000-8000-000000000105'),true);
select set_config('wantiss.internal_media_approval','disposable fixture approval',true);
select set_config('wantiss.internal_media_receipt',receipt::text,true) from media_receipt_fixture;
""")
print((root / 'phase6_1_media_receipt_operator.sql').read_text())
print(r"""
-- Real registration precedes the policy transaction. A freshly inserted
-- clock_timestamp in this all-in-one rollback fixture must remain hidden
-- until it is no later than the transaction's presentation timestamp.
do $$begin
 if jsonb_array_length(wantiss_discovery_private.goodies_measured_media('product','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'))<>0 then raise exception 'Future verification timestamp admitted';end if;
end$$;
select 'PASS 6.1-media-enable-0 future measurement timestamp stays hidden';
update wantiss_discovery_private.goodies_media_dimensions set verified_at=now();
create function pg_temp.enable_media() returns void language plpgsql as $fn$begin execute $body$
""")
print((root / 'phase6_1_media_enable_operator.sql').read_text())
print(r"""
$body$;end$fn$;
savepoint bad_deadline;
select set_config('wantiss.internal_media_expected_end',(now()+interval '2 hours')::text,true);
do $$begin begin perform pg_temp.enable_media();raise exception 'Extended deadline admitted';exception when raise_exception then if sqlerrm='Extended deadline admitted' then raise;end if;end;end$$;
rollback to bad_deadline;
release savepoint bad_deadline;
select 'PASS 6.1-media-enable-1 extension of the approved deadline is refused';
select pg_temp.enable_media();
do $$declare old_r record;new_r record;begin
 select * into strict old_r from wantiss_discovery_private.feature_release_revisions where revision='70000000-0000-4000-8000-000000000105';
 select r.* into strict new_r from wantiss_discovery_private.feature_release_current c join wantiss_discovery_private.feature_release_revisions r using(feature,market_id,revision);
 if new_r.revision=old_r.revision or new_r.revision_number<=old_r.revision_number or not new_r.allow_media or new_r.allow_search or new_r.lifecycle<>'internal_preview' or new_r.effective_until<>old_r.effective_until then raise exception 'successor boundary violated';end if;
 if (select count(*) from wantiss_discovery_private.goodies_preview_sources where revision=new_r.revision and business_id='20000000-0000-4000-8000-000000000001')<>1
 or (select count(*) from wantiss_discovery_private.goodies_preview_audience where revision=new_r.revision and account_id='80000000-0000-4000-8000-000000000001' and session_id='81000000-0000-4000-8000-000000000001')<>1 then raise exception 'source or audience changed';end if;
 if exists(select 1 from wantiss_discovery_private.goodies_preview_audience a where a.revision=new_r.revision and a.expires_at<>(select expires_at from wantiss_discovery_private.goodies_preview_audience where revision=old_r.revision)) then raise exception 'audience lifetime extended';end if;
 if not exists(select 1 from cron.job where position(quote_literal(new_r.revision::text) in command)>0 and position(quote_literal(old_r.revision::text) in command)=0 and active) then raise exception 'schedule not re-pinned';end if;
 if (select count(*) from wantiss_discovery_private.candidates where release_revision=new_r.revision)<>2 then raise exception 'source not reprojected';end if;
 if old_r.allow_media then raise exception 'old immutable policy changed';end if;
end$$;
select 'PASS 6.1-media-enable-2 immutable successor preserves exact audience/source/deadline, re-pins scheduler and reprojects';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
do $$declare e jsonb;begin
 e:=wantiss_discovery_private.goodies_feed_entry('product','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',now()+interval '5 seconds');
 if e->'listing'->'media'->0->>'width' is distinct from '640' then raise exception 'enrolled buyer media unavailable';end if;
end$$;
select set_config('request.jwt.claims','{}',true);
do $$begin
 if exists(select 1 from public.wantiss_shopping_markets m cross join (values('discover'),('search'),('viewMedia'))cap(name) cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,cap.name)d where d.allowed) then raise exception 'public capability opened';end if;
 if wantiss_discovery_private.goodies_feed_entry('product','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',now()+interval '5 seconds') is not null then raise exception 'no-session media exposed';end if;
end$$;
select 'PASS 6.1-media-enable-3 enrolled buyer gets verified media while public/no-session paths stay closed';
rollback;
select 'PASS 6.1-media-enable-4 all media/policy/job fixtures rolled back';
""")
