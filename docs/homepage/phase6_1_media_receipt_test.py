"""Generate rollback-only tests of the exact operator media receipt SQL."""
from pathlib import Path
source = (Path(__file__).resolve().parent / "phase6_1_media_receipt_operator.sql").read_text()
print(r"""
\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claims','{}',true);
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000105','goodies','30000000-0000-4000-8000-000000000001',105,'internal_preview','normal',true,false,false,1,now(),now()+interval '1 hour','fixture','fixture','media receipt fixture');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000105');
insert into wantiss_discovery_private.goodies_preview_sources values('70000000-0000-4000-8000-000000000105','20000000-0000-4000-8000-000000000001');
insert into wantiss_discovery_private.goodies_preview_audience(revision,account_id,session_id,expires_at) values('70000000-0000-4000-8000-000000000105','80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001',now()+interval '30 minutes');
update wantiss_discovery_private.source_adapters set enabled=true where feature='goodies';
update storage.objects set metadata='{"mimetype":"image/jpeg","eTag":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","size":1234}' where id='90000000-0000-4000-8000-000000000001';
create temp table media_receipt_fixture as select jsonb_build_object('object_id','90000000-0000-4000-8000-000000000001','object_version','fixture-v1','etag',repeat('a',32),'width',640,'height',480,'sha256',repeat('b',64),'size',1234,'mime','image/jpeg') receipt;
create function pg_temp.record_receipt(r jsonb) returns void language plpgsql as $fn$
begin
 perform set_config('wantiss.internal_media_receipt',r::text,true);
 execute $body$
""")
print(source)
print(r"""
$body$;
end$fn$;
select pg_temp.record_receipt(receipt) from media_receipt_fixture;
select pg_temp.record_receipt(receipt) from media_receipt_fixture;
do $assert$begin
 if (select count(*) from wantiss_discovery_private.goodies_media_dimensions where width=640 and height=480)<>1 then raise exception 'Exact receipt not idempotent';end if;
 if exists(select 1 from wantiss_discovery_private.feature_release_revisions where revision='70000000-0000-4000-8000-000000000105' and allow_media) then raise exception 'Receipt changed media capability';end if;
end$assert$;
select 'PASS 6.1-receipt-1 exact designated source metadata records dimensions without media activation; repeat idempotent';
do $assert$declare r jsonb;variant jsonb;begin
 select receipt into r from media_receipt_fixture;
 for variant in select x from (values(r||'{"object_version":"wrong"}'::jsonb),(r||'{"etag":"cccccccccccccccccccccccccccccccc"}'::jsonb),(r||'{"size":1235}'::jsonb),(r||'{"mime":"image/png"}'::jsonb),(r||'{"width":100001}'::jsonb),(r||'{"width":641}'::jsonb),(r||'{"sha256":"invalid"}'::jsonb),(r||'{"object_id":"90000000-0000-4000-8000-000000000002"}'::jsonb)) t(x)
 loop
  begin perform pg_temp.record_receipt(variant);raise exception 'Bad receipt accepted';exception when others then if sqlerrm='Bad receipt accepted' then raise;end if;end;
 end loop;
end$assert$;
select 'PASS 6.1-receipt-2 invalid receipt, metadata drift and conflicting dimensions rejected';
update storage.buckets set public=false where id='listing-photos';
do $assert$begin
 begin perform pg_temp.record_receipt((select receipt from media_receipt_fixture));raise exception 'Private bucket accepted';exception when no_data_found then null;end;
end$assert$;
update storage.buckets set public=true where id='listing-photos';
delete from wantiss_discovery_private.goodies_preview_sources where revision='70000000-0000-4000-8000-000000000105';
do $assert$begin
 begin perform pg_temp.record_receipt((select receipt from media_receipt_fixture));raise exception 'Revoked source accepted';exception when no_data_found then null;end;
end$assert$;
select 'PASS 6.1-receipt-3 private bucket and revoked source rejected';
rollback;
do $assert$begin
 if exists(select 1 from wantiss_discovery_private.goodies_media_dimensions) or exists(select 1 from wantiss_discovery_private.feature_release_current) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) then raise exception 'Receipt fixture residue';end if;
end$assert$;
select 'PASS 6.1-receipt-4 rollback leaves media and release closed';
""")
