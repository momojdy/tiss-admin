\set ON_ERROR_STOP on
-- Disposable PostgreSQL only; no live source or session fixtures.
select pg_sleep(case when extract(second from clock_timestamp())>=50 then 61-extract(second from clock_timestamp()) else 0 end);
begin;
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000101','goodies','30000000-0000-4000-8000-000000000001',101,'internal_preview','normal',true,false,true,1,now(),now()+interval '1 hour','fixture only','fixture only','editor fixture');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000101');
insert into wantiss_discovery_private.goodies_preview_sources values('70000000-0000-4000-8000-000000000101','20000000-0000-4000-8000-000000000001');
insert into wantiss_discovery_private.goodies_preview_audience(revision,account_id,session_id,expires_at)
values('70000000-0000-4000-8000-000000000101','80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001',now()+interval '30 minutes');
update wantiss_discovery_private.source_adapters set enabled=true;
select set_config('request.jwt.claims','{}',true);
do $$declare w record;begin
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120) loop
  if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'fixture projection failed';end if;
 end loop;
 begin perform public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001');raise exception 'missing session admitted';exception when sqlstate '28000' then null;end;
end$$;
insert into wantiss_discovery_private.goodies_media_dimensions(object_id,object_version,etag,width,height,verified_at)
values('90000000-0000-4000-8000-000000000001','fixture-v1','fixture-etag',640,480,now());
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $$begin
 begin perform public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001');raise exception 'buyer preview escalation';exception when insufficient_privilege then null;end;
end$$;
reset role;
select 'PASS 6.1-editor-1 actual session and staff permission required; buyer cannot access editor projection';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000002","session_id":"81000000-0000-4000-8000-000000000002"}',true);
set local role authenticated;
do $$declare p jsonb;e jsonb;begin
 p:=public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001');
 if jsonb_array_length(p->'entries') is distinct from 2 or p->>'hasMore' is distinct from 'false' or p->'nextCursor' is distinct from 'null'::jsonb then raise exception 'editor page malformed %',p;end if;
 e:=p->'entries'->1;
 if e->>'entryId' is distinct from '["goodies","product","10000000-0000-4000-8000-000000000001"]'
 or e->'listing'->'merchant'->>'publicId' is distinct from 'fixture-original-store'
 or e->'listing'->'media'->0->>'width' is distinct from '640' or e->'listing'->'media'->0->>'height' is distinct from '480'
 or (p->>'validUntil')::timestamptz>now()+interval '5 seconds' or e->'listing'?'business_id' then raise exception 'source metadata/media/privacy mismatch';end if;
 if public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000002')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'unapproved market admitted';end if;
 if public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001')->>'contextRevision','limit',20))->>'code' is distinct from 'UNAVAILABLE' then raise exception 'editor secretly granted buyer preview';end if;
end$$;
reset role;
select 'PASS 6.1-editor-2 real source projection and measured media; wrong market denied; no buyer impersonation';
savepoint changed_source;
update public.goodies_products set stock=0 where id='10000000-0000-4000-8000-000000000001';
do $$declare p jsonb;begin
 p:=public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001');
 if exists(select 1 from jsonb_array_elements(p->'entries') e where e->'listing'->'ref'->>'kind'='product') then raise exception 'withdrawn product appeared';end if;
end$$;
rollback to changed_source;
release savepoint changed_source;
select 'PASS 6.1-editor-3 staff preview rechecks current stock and source invalidation';
savepoint changed_object;
update storage.objects set version='changed-version' where id='90000000-0000-4000-8000-000000000001';
do $$declare p jsonb;begin
 p:=public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001');
 if exists(select 1 from jsonb_array_elements(p->'entries') e where jsonb_array_length(e->'listing'->'media')<>0) then raise exception 'stale media measurement appeared';end if;
end$$;
rollback to changed_object;
release savepoint changed_object;
select 'PASS 6.1-editor-4 staff preview rejects replaced media bytes';
savepoint revoked_source;
delete from wantiss_discovery_private.goodies_preview_sources;
do $$begin
 if jsonb_array_length(public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001')->'entries') is distinct from 0 then raise exception 'revoked source appeared';end if;
end$$;
rollback to revoked_source;
release savepoint revoked_source;
select 'PASS 6.1-editor-5 source enrollment revocation immediately hides editor cards';
savepoint expired_session;
update auth.sessions set not_after=now() where id='81000000-0000-4000-8000-000000000002';
do $$begin
 begin perform public.wantiss_goodies_discovery_editor_v1('30000000-0000-4000-8000-000000000001');raise exception 'expired staff session admitted';exception when sqlstate '28000' then null;end;
end$$;
rollback to expired_session;
release savepoint expired_session;
do $$declare r text;begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_function_privilege(r,'wantiss_discovery_private.goodies_authorized_entry(text,uuid,uuid,timestamptz,uuid,boolean)','execute') or has_function_privilege(r,'wantiss_discovery_private.goodies_measured_media(text,uuid,uuid)','execute') then raise exception 'private assembly privilege';end if;
  if has_function_privilege(r,'public.wantiss_goodies_discovery_editor_v1(uuid)','execute') is distinct from (r='authenticated') then raise exception 'gateway privilege';end if;
 end loop;
 if exists(select 1 from public.wantiss_shopping_markets m cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,'discover') d where d.allowed) then raise exception 'public gate changed';end if;
end$$;
select 'PASS 6.1-editor-6 expired session, internal helper privileges and public release boundary preserved';
rollback;
do $$begin
 if exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.feature_release_current) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) then raise exception 'fixture residue';end if;
end$$;
select 'PASS 6.1-editor-7 rollback restores baseline';
