\set ON_ERROR_STOP on
select pg_sleep(case when extract(second from clock_timestamp())>=50
 then 61-extract(second from clock_timestamp()) else 0 end);
begin;
-- Staff and vendor decisions in the shared disposable fixture.
create or replace function public.wantiss_has_permission(text,text) returns boolean language sql stable as $$
 select auth.uid()='80000000-0000-4000-8000-000000000002'::uuid and $1='content.manage' and $2='view'
$$;
create or replace function private.goodies_merchant_can_operate(uuid) returns boolean language sql stable as $$
 select $1='20000000-0000-4000-8000-000000000001'::uuid
$$;
insert into public.business_members(business_id,user_id,role)
values('20000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000002','owner');
create function pg_temp.switch_actor(staff boolean default false) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('role','authenticated',
   'sub',case when staff then '80000000-0000-4000-8000-000000000002' else '80000000-0000-4000-8000-000000000001' end,
   'session_id',case when staff then '81000000-0000-4000-8000-000000000002' else '81000000-0000-4000-8000-000000000001' end)::text,true)
$$;
select pg_temp.switch_actor(true);
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_search,allow_media,contract_version,effective_from,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000303','goodies','30000000-0000-4000-8000-000000000001',303,'released','normal',true,true,1,now(),'fixture','fixture','search experience');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000303');
update wantiss_discovery_private.source_adapters set enabled=true;
update public.goodies_products set name='Eligible fixture pizza',updated_at=now()
where id='10000000-0000-4000-8000-000000000001';
insert into wantiss_discovery_private.goodies_media_dimensions(object_id,object_version,etag,width,height,verified_at)
values('90000000-0000-4000-8000-000000000001','fixture-v1','fixture-etag',640,480,now());
do $$declare w record; begin
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120)
 where source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') loop
  if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'fixture projection failed';end if;
 end loop;
end$$;
insert into wantiss_discovery_private.search_visual_signatures(feature,kind,source_id,object_id,object_version,signature)
values('goodies','product','10000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','fixture-v1',repeat('10',32)::bit(64));

set local role authenticated;
do $$declare item jsonb;begin
 item:=public.wantiss_vendor_goodies_listing_code('10000000-0000-4000-8000-000000000001','EXACT-123',true);
 if item->>'barcode' is distinct from 'EXACT-123' or item->>'listingUrl' not like 'https://wantiss.app/listing/%' then raise exception 'vendor code missing';end if;
end$$;
reset role;
select pg_temp.switch_actor();
create function pg_temp.market() returns uuid language sql as $$select '30000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.context_revision() returns text language sql as $$select public.wantiss_discovery_context_v1(pg_temp.market())->>'contextRevision'$$;
create function pg_temp.search(q text, extra jsonb default '{}'::jsonb) returns jsonb language sql as $$
 select public.wantiss_discovery_search_v1(pg_temp.market(),jsonb_build_object('v',1,'query',q,'limit',12,'contextRevision',pg_temp.context_revision())||extra)
$$;

set local role authenticated;
do $$declare item jsonb; route jsonb; begin
 item:=pg_temp.search('fixture','{"kind":"product"}')->'entries'->0->'listing';
 if item->'ref'->>'kind' is distinct from 'product' or jsonb_array_length(pg_temp.search('fixture','{"kind":"merchant"}')->'entries') is distinct from 1
 or pg_temp.search('fixture','{"kind":"all-features"}')->>'code' is distinct from 'INVALID_REQUEST' then raise exception 'search filters incorrect';end if;
 route:=public.wantiss_goodies_search_route_v1(pg_temp.market(),pg_temp.context_revision(),'product','10000000-0000-4000-8000-000000000001',item->>'sourceRevision');
 if route->>'storeId' is distinct from 'fixture-original-store' then raise exception 'search detail route failed %',route;end if;
 if public.wantiss_goodies_discovery_route_v1(pg_temp.market(),pg_temp.context_revision(),'product','10000000-0000-4000-8000-000000000001',item->>'sourceRevision')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'search leaked into discovery';end if;
 begin perform public.wantiss_vendor_goodies_listing_code('10000000-0000-4000-8000-000000000001','SPOOF',true); raise exception 'buyer vendor write';exception when insufficient_privilege then null;end;
 begin perform public.wantiss_search_admin_metrics_v1();raise exception 'buyer analytics access';exception when insufficient_privilege then null;end;
end$$;
reset role;
select 'PASS 3.7–3.9 typed filtering and current source destination; no cross-surface or role access';

create temporary table lookup_code as select qr_token from wantiss_discovery_private.search_codes;
grant select on lookup_code to authenticated;
set local role authenticated;
do $$declare hit jsonb; mode text; value text; begin
 for mode,value in select * from (values ('barcode','EXACT-123'),('qr',(select qr_token::text from lookup_code)),('image',repeat('10',32))) t(mode,value) loop
  hit:=public.wantiss_search_lookup_v1(pg_temp.market(),pg_temp.context_revision(),mode,value);
  if hit->'entries'->0->'listing'->>'title' is distinct from 'Eligible fixture pizza' then raise exception 'lookup failed % %',mode,hit;end if;
 end loop;
 if jsonb_array_length(public.wantiss_search_lookup_v1(pg_temp.market(),pg_temp.context_revision(),'barcode','EXACT-12')->'entries') is distinct from 0
 or jsonb_array_length(public.wantiss_search_lookup_v1(pg_temp.market(),pg_temp.context_revision(),'image',repeat('01',32))->'entries') is distinct from 0
 then raise exception 'inexact code or unrelated image matched';end if;
end$$;
reset role;
update storage.objects set version='fixture-v2';
set local role authenticated;
do $$begin
 if jsonb_array_length(public.wantiss_search_lookup_v1(pg_temp.market(),pg_temp.context_revision(),'image',repeat('10',32))->'entries') is distinct from 0
 then raise exception 'stale image matched';end if;
end$$;
reset role;
select 'PASS 3.10–3.12 verified QR and exact barcode; visual similarity and object version invalidation';

delete from wantiss_discovery_private.search_budgets;
set local role authenticated;
do $$begin
 perform pg_temp.search('pizza');
 if public.wantiss_search_trending_v1(pg_temp.market()) is distinct from '[]'::jsonb then raise exception 'unsubmitted activity leaked';end if;
 for i in 1..5 loop
  perform pg_temp.search('pizza','{"submitted":true}');
 end loop;
 if public.wantiss_search_trending_v1(pg_temp.market()) is distinct from '["Eligible fixture pizza"]'::jsonb then raise exception 'aggregate trending missing';end if;
end$$;
reset role;
select pg_temp.switch_actor(true);
set local role authenticated;
do $$begin
 if public.wantiss_search_admin_metrics_v1()->>'submitted' is distinct from '5' then raise exception 'staff aggregate incorrect';end if;
end$$;
reset role;
rollback;
select 'PASS 3.5/3.13 canonical trending and staff-only aggregate counters';
