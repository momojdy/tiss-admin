\set ON_ERROR_STOP on
-- Disposable PostgreSQL ONLY, after Phase 6.1 fixtures/candidate. No live use.
-- Every positive internal policy, identity enrollment, measurement and adapter
-- enable is rollback-only; the original public release decision must stay closed.
-- Start a positive fixture transaction away from the real minute-grid
-- boundary. Runtime correctly expires cards at that boundary; this avoids
-- testing an arbitrary CI clock rollover instead of the intended scenario.
select pg_sleep(case when extract(second from clock_timestamp())>=50
 then 61-extract(second from clock_timestamp()) else 0 end);
begin;
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000101','goodies','30000000-0000-4000-8000-000000000001',101,'internal_preview','normal',true,false,true,1,now(),now()+interval '1 hour','fixture only','fixture only','restricted preview fixture');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000101');
insert into wantiss_discovery_private.goodies_preview_sources values('70000000-0000-4000-8000-000000000101','20000000-0000-4000-8000-000000000001');
insert into wantiss_discovery_private.goodies_preview_audience(revision,account_id,session_id,expires_at)
values('70000000-0000-4000-8000-000000000101','80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001',now()+interval '30 minutes');
select set_config('request.jwt.claims','{}',true);
do $test$begin
 if exists(select 1 from wantiss_discovery_private.discovery_release_decision('goodies','30000000-0000-4000-8000-000000000001','discover') where allowed) then raise exception 'preview publicly released';end if;
 if exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies','30000000-0000-4000-8000-000000000001','discover') where allowed) then raise exception 'worker/no session obtained buyer access';end if;
 if wantiss_discovery_private.discovery_projection_revision('goodies','30000000-0000-4000-8000-000000000001') is distinct from '70000000-0000-4000-8000-000000000101'::uuid then raise exception 'internal projection policy unavailable';end if;
 if not wantiss_discovery_private.goodies_preview_source_allowed('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000101') or wantiss_discovery_private.goodies_preview_source_allowed('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000101') then raise exception 'source scope invalid';end if;
end$test$;
select 'PASS 6.1-preview-1 public gate remains closed, worker revision distinct from audience, source scope bounded';
update wantiss_discovery_private.source_adapters set enabled=true where feature='goodies';
do $test$declare w record;v_count integer:=0;begin
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120) where source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') loop
  if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'preview fixture projection failed';end if;
  v_count:=v_count+1;
 end loop;
 if v_count<>2 then raise exception 'missing preview projections %',v_count;end if;
end$test$;
insert into wantiss_discovery_private.goodies_media_dimensions(object_id,object_version,etag,width,height,verified_at)
values('90000000-0000-4000-8000-000000000001','fixture-v1','fixture-etag',640,480,now());
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $test$declare ctx jsonb;j jsonb;e jsonb;r jsonb;begin
 ctx:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',ctx->>'contextRevision','limit',20));
 if jsonb_array_length(j->'entries') is distinct from 2 then raise exception 'designated buyer feed missing % (elapsed %)',j,clock_timestamp()-transaction_timestamp();end if;
 select x->'listing' into strict e from jsonb_array_elements(j->'entries') x where x->'listing'->'ref'->>'kind'='product';
 if e->'media'->0->>'width' is distinct from '640' then raise exception 'fixture media denied';end if;
 r:=public.wantiss_goodies_discovery_route_v1('30000000-0000-4000-8000-000000000001',ctx->>'contextRevision','product','10000000-0000-4000-8000-000000000001',e->>'sourceRevision');
 if r->>'storeId' is distinct from 'fixture-original-store' then raise exception 'designated buyer route missing %',r;end if;
 perform set_config('wantiss_test.preview_context',ctx->>'contextRevision',true);
 perform set_config('wantiss_test.preview_revision',e->>'sourceRevision',true);
end$test$;
reset role;
select 'PASS 6.1-preview-2 designated live-session fixture sees original product, merchant, measured fixture media and route through existing public invoker RPCs';
do $test$begin
 if exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies','30000000-0000-4000-8000-000000000001','search') where allowed) then raise exception 'preview enables search';end if;
 if exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies','30000000-0000-4000-8000-000000000002','discover') where allowed) then raise exception 'cross market preview';end if;
end$test$;
select 'PASS 6.1-preview-3 search and unapproved market denied even for designated buyer';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000002","session_id":"81000000-0000-4000-8000-000000000002","user_metadata":{"preview":true,"admin":true}}',true);
set local role authenticated;
do $test$declare ctx jsonb;j jsonb;r jsonb;begin
 ctx:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',ctx->>'contextRevision','limit',20));
 if j->>'code' is distinct from 'UNAVAILABLE' then raise exception 'ordinary/staff buyer feed admitted %',j;end if;
 r:=public.wantiss_goodies_discovery_route_v1('30000000-0000-4000-8000-000000000001',ctx->>'contextRevision','product','10000000-0000-4000-8000-000000000001',current_setting('wantiss_test.preview_revision'));
 if r->>'code' is distinct from 'UNAVAILABLE' then raise exception 'ordinary buyer route admitted %',r;end if;
 j:=public.wantiss_goodies_discovery_admin_v1();
 if exists(select 1 from jsonb_array_elements(j->'markets') m where (m->>'allowed')::boolean) then raise exception 'admin falsely reports public release';end if;
end$test$;
reset role;
select 'PASS 6.1-preview-4 unlisted buyer/staff account and self-asserted metadata denied, existing staff aggregate does not claim release';
-- Same account with another actual session row must not inherit access.
insert into auth.sessions(id,user_id) values('81000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000003"}',true);
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant('30000000-0000-4000-8000-000000000001')) then raise exception 'different session inherited preview';end if;
end$test$;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000002"}',true);
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant('30000000-0000-4000-8000-000000000001')) then raise exception 'foreign session accepted';end if;
end$test$;
select 'PASS 6.1-preview-5 same-account new session and foreign session denied';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
savepoint role_check;
insert into public.account_modes values('80000000-0000-4000-8000-000000000001','vendor');
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant('30000000-0000-4000-8000-000000000001')) then raise exception 'mixed account admitted';end if;
end$test$;
rollback to role_check;
release savepoint role_check;
savepoint session_check;
update auth.sessions set not_after=now()-interval '1 second' where id='81000000-0000-4000-8000-000000000001';
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant('30000000-0000-4000-8000-000000000001')) then raise exception 'expired session admitted';end if;
end$test$;
rollback to session_check;
release savepoint session_check;
savepoint user_check;
update auth.users set is_anonymous=true where id='80000000-0000-4000-8000-000000000001';
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant('30000000-0000-4000-8000-000000000001')) then raise exception 'anonymous account admitted';end if;
end$test$;
update auth.users set is_anonymous=false,banned_until=now()+interval '1 day' where id='80000000-0000-4000-8000-000000000001';
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant('30000000-0000-4000-8000-000000000001')) then raise exception 'banned account admitted';end if;
end$test$;
rollback to user_check;
release savepoint user_check;
select 'PASS 6.1-preview-6 mixed-mode, expired session, anonymous and banned account denied';
savepoint source_check;
delete from wantiss_discovery_private.goodies_preview_sources where revision='70000000-0000-4000-8000-000000000101';
do $test$begin
 if public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001')->>'contextRevision' is not distinct from current_setting('wantiss_test.preview_context') then raise exception 'source change did not invalidate context';end if;
 if wantiss_discovery_private.goodies_feed_entry('product','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',now()+interval '5 seconds') is not null or wantiss_discovery_private.goodies_verified_media('product','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001')<>'[]'::jsonb then raise exception 'withdrawn test source admitted';end if;
end$test$;
rollback to source_check;
release savepoint source_check;
select 'PASS 6.1-preview-7 removing designated merchant invalidates context and blocks existing candidate and media';
-- Revocation/expiry must invalidate the context and not permit a stale route.
update wantiss_discovery_private.goodies_preview_audience set expires_at=now()-interval '1 second' where revision='70000000-0000-4000-8000-000000000101';
set local role authenticated;
do $test$declare ctx jsonb;r jsonb;begin
 ctx:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 if ctx->>'contextRevision' is not distinct from current_setting('wantiss_test.preview_context') then raise exception 'revoked grant context reused';end if;
 r:=public.wantiss_goodies_discovery_route_v1('30000000-0000-4000-8000-000000000001',current_setting('wantiss_test.preview_context'),'product','10000000-0000-4000-8000-000000000001',current_setting('wantiss_test.preview_revision'));
 if r->>'code' is distinct from 'CONTEXT_CHANGED' then raise exception 'revoked route not invalidated %',r;end if;
end$test$;
reset role;
select 'PASS 6.1-preview-8 audience expiry invalidates old context and route';
do $test$declare v_role text;begin
 foreach v_role in array array['anon','authenticated','service_role'] loop
  if has_table_privilege(v_role,'wantiss_discovery_private.goodies_preview_audience','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  or has_table_privilege(v_role,'wantiss_discovery_private.goodies_preview_sources','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  or has_any_column_privilege(v_role,'wantiss_discovery_private.goodies_preview_audience','SELECT,INSERT,UPDATE,REFERENCES')
  or has_any_column_privilege(v_role,'wantiss_discovery_private.goodies_preview_sources','SELECT,INSERT,UPDATE,REFERENCES')
  or has_function_privilege(v_role,'wantiss_discovery_private.goodies_preview_buyer_grant(uuid)','EXECUTE')
  or has_function_privilege(v_role,'wantiss_discovery_private.discovery_consumer_decision(text,uuid,text)','EXECUTE')
  then raise exception 'direct preview privilege %',v_role;end if;
 end loop;
end$test$;
select 'PASS 6.1-preview-9 no direct preview table or function access for client roles';
rollback;
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_audience)
 or exists(select 1 from wantiss_discovery_private.goodies_preview_sources)
 or exists(select 1 from wantiss_discovery_private.feature_release_current)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.goodies_media_dimensions)
 then raise exception 'preview fixture residue';end if;
end$test$;
select 'PASS 6.1-preview-10 rollback leaves preview tables empty and discovery closed';

-- Invalid policy variants must fail even when a buyer/source grant exists.
-- Separate rollback-only transaction: no dependency on positive feed TTL.
begin;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
do $matrix$
declare v record;rid uuid;rev integer:=200;mk constant uuid:='30000000-0000-4000-8000-000000000001';
begin
 for v in select * from (values
 ('no-expiry','internal_preview','normal',true,false,1,now()-interval '1 hour',null::timestamptz,'fixture','fixture'),
 ('expired','internal_preview','normal',true,false,1,now()-interval '2 hours',now()-interval '1 hour','fixture','fixture'),
 ('future','internal_preview','normal',true,false,1,now()+interval '1 hour',now()+interval '2 hours','fixture','fixture'),
 ('no-approval','internal_preview','normal',true,false,1,now(),now()+interval '1 hour',null,'fixture'),
 ('no-evidence','internal_preview','normal',true,false,1,now(),now()+interval '1 hour','fixture',null),
 ('search-enabled','internal_preview','normal',true,true,1,now(),now()+interval '1 hour','fixture','fixture'),
 ('discovery-disabled','internal_preview','normal',false,false,1,now(),now()+interval '1 hour','fixture','fixture'),
 ('wrong-contract','internal_preview','normal',true,false,2,now(),now()+interval '1 hour','fixture','fixture'),
 ('maintenance','internal_preview','maintenance',true,false,1,now(),now()+interval '1 hour','fixture','fixture'),
 ('emergency-stop','internal_preview','emergency_stop',true,false,1,now(),now()+interval '1 hour','fixture','fixture'),
 ('limited-release','limited_release','normal',true,false,1,now(),now()+interval '1 hour','fixture','fixture')
 ) x(name,lifecycle,operational_state,discover,search,contract_version,starts,ends,approval,evidence)
 loop
  rev:=rev+1;rid:=gen_random_uuid();
  insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
  values(rid,'goodies',mk,rev,v.lifecycle,v.operational_state,v.discover,v.search,true,v.contract_version,v.starts,v.ends,v.approval,v.evidence,'invalid fixture matrix');
  insert into wantiss_discovery_private.feature_release_current values('goodies',mk,rid)
  on conflict(feature,market_id) do update set revision=excluded.revision;
  insert into wantiss_discovery_private.goodies_preview_sources values(rid,'20000000-0000-4000-8000-000000000001');
  insert into wantiss_discovery_private.goodies_preview_audience(revision,account_id,session_id,expires_at)
  values(rid,'80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001',now()+interval '30 minutes');
  if exists(select 1 from wantiss_discovery_private.goodies_preview_policy(mk))
  or exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant(mk))
  or exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies',mk,'discover') where allowed)
  or wantiss_discovery_private.discovery_projection_revision('goodies',mk) is not null
  then raise exception 'invalid preview policy admitted: %',v.name;end if;
 end loop;
end$matrix$;
select 'PASS 6.1-preview-11 all eleven invalid policy variants deny projection and buyer even with fixture grants';
rollback;
