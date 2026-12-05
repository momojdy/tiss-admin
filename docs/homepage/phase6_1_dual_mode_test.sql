\set ON_ERROR_STOP on
-- Disposable PostgreSQL only. All policies, identities and source work roll back.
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

insert into public.account_modes(user_id,mode) values('80000000-0000-4000-8000-000000000001','business');
insert into wantiss_discovery_private.goodies_preview_session_mode(session_id,account_id,expires_at)
values('81000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001',now()+interval '20 minutes');
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001","user_metadata":{"mode":"buyer"}}',true);
set local role authenticated;
do $test$declare j jsonb;c jsonb;e jsonb;g uuid;oldctx text;oldrev text;oldcursor text;begin
 j:=public.wantiss_goodies_preview_mode_v1(null,null);
 if j->>'mode' is distinct from 'inactive' then raise exception 'not initially inactive';end if;
 g:=(j->>'generation')::uuid;
 c:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',c->>'contextRevision','limit',20));
 if j->>'code' is distinct from 'UNAVAILABLE' then raise exception 'local metadata admitted inactive preview';end if;
 j:=public.wantiss_goodies_preview_mode_v1('buyer',g);
 if j->>'mode' is distinct from 'buyer' or j->>'code' is distinct from 'OK' then raise exception 'enrolled buyer transition failed %',j;end if;
 if public.wantiss_goodies_preview_mode_v1('business',g)->>'code' is distinct from 'CONTEXT_CHANGED' then raise exception 'stale transition accepted';end if;
 g:=(j->>'generation')::uuid;
 c:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 oldctx:=c->>'contextRevision';
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',oldctx,'limit',20));
 if jsonb_array_length(j->'entries') is distinct from 2 then raise exception 'dual-mode feed missing %',j;end if;
 select x->'listing' into strict e from jsonb_array_elements(j->'entries') x where x->'listing'->'ref'->>'kind'='product';
 oldrev:=e->>'sourceRevision';
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',oldctx,'limit',1));
 oldcursor:=j->>'nextCursor';
 if oldcursor is null then raise exception 'cursor fixture missing %',j;end if;
 if public.wantiss_goodies_discovery_route_v1('30000000-0000-4000-8000-000000000001',oldctx,'product','10000000-0000-4000-8000-000000000001',oldrev)->>'storeId' is distinct from 'fixture-original-store' then raise exception 'dual-mode route failed';end if;
 j:=public.wantiss_goodies_preview_mode_v1('business',g);
 if j->>'mode' is distinct from 'business' then raise exception 'business transition failed';end if;
 g:=(j->>'generation')::uuid;
 if public.wantiss_goodies_discovery_route_v1('30000000-0000-4000-8000-000000000001',oldctx,'product','10000000-0000-4000-8000-000000000001',oldrev)->>'code' is distinct from 'CONTEXT_CHANGED' then raise exception 'old route survived switch';end if;
 c:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',c->>'contextRevision','limit',20));
 if j->>'code' is distinct from 'UNAVAILABLE' then raise exception 'business feed admitted';end if;
 j:=public.wantiss_goodies_preview_mode_v1('buyer',g);
 if j->>'mode' is distinct from 'buyer' then raise exception 'return to buyer failed';end if;
 c:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 if c->>'contextRevision' is not distinct from oldctx then raise exception 'old buyer context revived';end if;
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',c->>'contextRevision','limit',1,'cursor',oldcursor));
 if j->>'code' is distinct from 'CURSOR_EXPIRED' then raise exception 'old cursor accepted %',j;end if;
 -- The transition reply is needed below; retrieve current generation afresh.
 j:=public.wantiss_goodies_preview_mode_v1(null,null);
 if public.wantiss_goodies_preview_mode_v1('buyer',g)->>'code' is distinct from 'CONTEXT_CHANGED' then raise exception 'replayed mode accepted';end if;
 g:=(j->>'generation')::uuid;
 if public.wantiss_goodies_preview_mode_v1('admin',g)->>'code' is distinct from 'INVALID_REQUEST' then raise exception 'invalid mode accepted';end if;
 j:=public.wantiss_goodies_preview_mode_v1('courier',g);
 if j->>'mode' is distinct from 'courier' then raise exception 'courier close failed';end if;
 j:=public.wantiss_goodies_preview_mode_v1('buyer',(j->>'generation')::uuid);
 if j->>'mode' is distinct from 'buyer' then raise exception 'buyer restore failed';end if;
 perform set_config('wantiss_test.dual_generation',j->>'generation',true);
end$test$;
reset role;
select 'PASS 6.1-dual-1 inactive denial, enrolled buyer feed/route, business/courier exit, fresh context, old cursor and stale transition rejection';
do $test$begin
 if (select count(*) from public.account_modes where user_id='80000000-0000-4000-8000-000000000001' and mode in ('buyer','business'))<>2 then raise exception 'account permissions changed';end if;
 if wantiss_discovery_private.goodies_preview_worker_ready('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') is null then raise exception 'worker did not recognize enrolled buyer';end if;
 update wantiss_discovery_private.goodies_preview_session_mode set mode='business';
 if wantiss_discovery_private.goodies_preview_worker_ready('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') is not null then raise exception 'worker ran in business mode';end if;
 update wantiss_discovery_private.goodies_preview_session_mode set mode='buyer';
 if exists(select 1 from wantiss_discovery_private.discovery_release_decision('goodies','30000000-0000-4000-8000-000000000001','discover') where allowed) then raise exception 'public gate opened';end if;
 if exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies','30000000-0000-4000-8000-000000000001','search') where allowed) then raise exception 'search gate opened';end if;
end$test$;
select 'PASS 6.1-dual-2 existing roles preserved, worker recognizes buyer, public/search denied';
insert into auth.sessions(id,user_id) values('81000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000003"}',true);
set local role authenticated;
do $test$begin
 if public.wantiss_goodies_preview_mode_v1('buyer',current_setting('wantiss_test.dual_generation')::uuid)->>'code' is distinct from 'NOT_ENROLLED' then raise exception 'other session admitted';end if;
end$test$;
reset role;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000002","session_id":"81000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $test$begin
 if public.wantiss_goodies_preview_mode_v1('buyer',current_setting('wantiss_test.dual_generation')::uuid)->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'foreign session admitted';end if;
end$test$;
reset role;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000002","session_id":"81000000-0000-4000-8000-000000000002","user_metadata":{"mode":"buyer","admin":true}}',true);
set local role authenticated;
do $test$begin
 if public.wantiss_goodies_preview_mode_v1('buyer',current_setting('wantiss_test.dual_generation')::uuid)->>'code' is distinct from 'NOT_ENROLLED' then raise exception 'staff autoenrolled';end if;
 if public.wantiss_goodies_discovery_admin_v1()->>'v' is distinct from '1' then raise exception 'staff monitoring broken';end if;
end$test$;
reset role;
select 'PASS 6.1-dual-3 same account alternate session, foreign session and unlisted staff denied; staff monitoring intact';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
savepoint expiry;
update wantiss_discovery_private.goodies_preview_session_mode set expires_at=now()-interval '1 second';
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant('30000000-0000-4000-8000-000000000001')) or wantiss_discovery_private.goodies_preview_worker_ready('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') is not null then raise exception 'expired mode admitted';end if;
 if public.wantiss_goodies_preview_mode_v1('buyer',current_setting('wantiss_test.dual_generation')::uuid)->>'code' is distinct from 'FORBIDDEN' then raise exception 'expired mode reactivated';end if;
end$test$;
rollback to expiry;
savepoint no_role;
delete from public.account_modes where user_id='80000000-0000-4000-8000-000000000001' and mode='buyer';
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_buyer_grant('30000000-0000-4000-8000-000000000001')) then raise exception 'removed buyer role admitted';end if;
end$test$;
rollback to no_role;
savepoint no_audience;
delete from wantiss_discovery_private.goodies_preview_audience;
do $test$begin
 if public.wantiss_goodies_preview_mode_v1('buyer',current_setting('wantiss_test.dual_generation')::uuid)->>'code' is distinct from 'FORBIDDEN' then raise exception 'revoked audience reactivated';end if;
end$test$;
rollback to no_audience;
savepoint no_session;
update auth.sessions set not_after=now()-interval '1 second' where id='81000000-0000-4000-8000-000000000001';
do $test$begin
 if public.wantiss_goodies_preview_mode_v1(null,null)->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'expired auth session read';end if;
end$test$;
rollback to no_session;
select 'PASS 6.1-dual-4 expired mode, removed buyer role, revoked audience and expired auth session fail closed';
do $test$declare r text;begin
 foreach r in array array['anon','authenticated','service_role'] loop
 if has_table_privilege(r,'wantiss_discovery_private.goodies_preview_session_mode','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(r,'wantiss_discovery_private.goodies_preview_session_mode','SELECT,INSERT,UPDATE,REFERENCES') or has_function_privilege(r,'wantiss_discovery_private.goodies_preview_mode_ok(uuid,uuid)','EXECUTE') then raise exception 'private mode privilege %',r;end if;
 if has_function_privilege(r,'public.wantiss_goodies_preview_mode_v1(text,uuid)','EXECUTE') is distinct from (r='authenticated') or has_function_privilege(r,'private.wantiss_goodies_preview_mode_v1(text,uuid)','EXECUTE') is distinct from (r='authenticated') then raise exception 'gateway privilege %',r;end if;
 end loop;
end$test$;
select 'PASS 6.1-dual-5 private mode storage inaccessible; gateway authenticated only';
rollback;
do $test$begin
 if exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode) or exists(select 1 from wantiss_discovery_private.goodies_preview_audience) or exists(select 1 from wantiss_discovery_private.feature_release_current) or exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) then raise exception 'dual-mode fixture residue';end if;
end$test$;
select 'PASS 6.1-dual-6 rollback leaves gates closed';
