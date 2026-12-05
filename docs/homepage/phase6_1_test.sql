\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
do $$begin
 if public.wantiss_goodies_discovery_route_v1('30000000-0000-4000-8000-000000000001',repeat('a',64),'product','10000000-0000-4000-8000-000000000001',repeat('a',64))->>'code' is distinct from 'CONTEXT_CHANGED' then raise exception 'bad context';end if;
 begin perform public.wantiss_goodies_discovery_admin_v1();raise exception 'buyer admin access';exception when insufficient_privilege then null;end;
end$$;
select 'PASS 6.1-1 route rejects unbound context and buyer cannot read staff status';
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_media,contract_version,effective_from,approval_ref,evidence_ref,reason) values('70000000-0000-4000-8000-000000000003','goodies','30000000-0000-4000-8000-000000000001',3,'released','normal',true,true,1,now(),'fixture only','fixture only','fixture only');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000003');
update wantiss_discovery_private.source_adapters set enabled=true;
do $$declare w record;begin
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120) where source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') loop
 if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'fixture projection';end if;
 end loop;
end$$;
create temp table ctx as select public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001')->>'contextRevision' revision;
create temp table page as select public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',revision,'limit',20)) result from ctx;
do $$declare j jsonb;begin
 select result into j from page;
 if jsonb_array_length(j->'entries')<>2 or j->'entries'->1->'listing'->'merchant'->>'publicId' is distinct from 'fixture-original-store' or j->'entries'->1->'listing'->'categoryIds'->>0 is distinct from 'goodies:restaurants' or j->'entries'->1->>'entryId' is distinct from '["goodies","product","10000000-0000-4000-8000-000000000001"]' or jsonb_array_length(j->'entries'->1->'listing'->'media')<>0 then raise exception 'feed metadata %',j;end if;
end$$;
select 'PASS 6.1-2 true source merchant, category and canonical identity; missing dimensions omit media';
insert into wantiss_discovery_private.goodies_media_dimensions(object_id,object_version,etag,width,height,verified_at) values('90000000-0000-4000-8000-000000000001','fixture-v1','fixture-etag',640,480,now());
do $$declare e jsonb;begin
 e:=wantiss_discovery_private.goodies_feed_entry('product','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',now()+interval '5 seconds');
 if e->'listing'->'media'->0->>'width' is distinct from '640' or e->'listing'->'media'->0->>'height' is distinct from '480' then raise exception 'verified image missing';end if;
 update storage.objects set version='fixture-v2';
 if wantiss_discovery_private.goodies_verified_media('product','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001')<>'[]'::jsonb then raise exception 'stale image accepted';end if;
 update storage.objects set version='fixture-v1';
 update storage.buckets set public=false;
 if wantiss_discovery_private.goodies_verified_media('product','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001')<>'[]'::jsonb then raise exception 'private media leaked';end if;
 update storage.buckets set public=true;
end$$;
select 'PASS 6.1-3 measured media exact version, private bucket and stale version denial';
do $$declare e jsonb;r jsonb;k text;i uuid;rev text;begin
 for k,i in select x->'listing'->'ref'->>'kind',(x->'listing'->'ref'->>'sourceId')::uuid from page cross join lateral jsonb_array_elements(result->'entries') x loop
  e:=wantiss_discovery_private.goodies_feed_entry(k,i,'30000000-0000-4000-8000-000000000001',now()+interval '5 seconds');rev:=e->'listing'->>'sourceRevision';
  r:=public.wantiss_goodies_discovery_route_v1('30000000-0000-4000-8000-000000000001',(select revision from ctx),k,i,rev);
  if r->>'storeId' is distinct from 'fixture-original-store' or r->>'sourceId' is distinct from i::text or r->>'kind' is distinct from k then raise exception 'route mapping %',r;end if;
 end loop;
end$$;
select 'PASS 6.1-4 source product and merchant route resolve original Goodies store key';
update public.goodies_products set stock=0 where id='10000000-0000-4000-8000-000000000001';
do $$declare e jsonb;begin select result->'entries'->1->'listing' into e from page;
 if public.wantiss_goodies_discovery_route_v1('30000000-0000-4000-8000-000000000001',(select revision from ctx),'product','10000000-0000-4000-8000-000000000001',e->>'sourceRevision')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'stale route admitted';end if;
end$$;
select 'PASS 6.1-5 source withdrawal between feed and tap rejects stale destination';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000002","session_id":"81000000-0000-4000-8000-000000000002"}',true);
set local role authenticated;
do $$declare j jsonb;begin j:=public.wantiss_goodies_discovery_admin_v1();
 if j->>'enabledAdapters' is distinct from '2' or jsonb_array_length(j->'markets')<>5 then raise exception 'staff status %',j;end if;
 begin perform * from wantiss_discovery_private.goodies_media_dimensions;raise exception 'direct media verification access';exception when insufficient_privilege then null;end;
end$$;
reset role;
select 'PASS 6.1-6 staff visibility and direct client media registry denial';
do $$declare r text;begin foreach r in array array['anon','service_role'] loop
 if has_function_privilege(r,'public.wantiss_goodies_discovery_admin_v1()','EXECUTE') or has_function_privilege(r,'public.wantiss_goodies_discovery_route_v1(uuid,text,text,uuid,text)','EXECUTE') then raise exception 'unexpected grant';end if;end loop;end$$;
select 'PASS 6.1-7 narrow gateway privileges only';
rollback;
do $$begin if exists(select 1 from wantiss_discovery_private.goodies_media_dimensions) or exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.feature_release_current) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) then raise exception 'fixture residue';end if;end$$;
select 'PASS 6.1-8 isolated rollback restores gated baseline';
