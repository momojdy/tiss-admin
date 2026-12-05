-- Phase 6.1 post-install inactive acceptance. Authorized database operator only.
-- Not a migration, positive release test, scheduler or media measurement.
-- No persistent writes. Expected baseline changes require founder review.
do $accept$
declare v_market uuid; v_role text; v_rpc text; v_json jsonb;
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.feature_release_current)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.goodies_media_dimensions)
 or exists(select 1 from wantiss_discovery_private.feed_cursors)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception 'Expected gated baseline without claims, candidates, media or cursors';end if;
 if exists(select 1 from wantiss_discovery_private.goodies_preview_audience)
 or exists(select 1 from wantiss_discovery_private.goodies_preview_sources)
 or exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode)
 then raise exception 'Unexpected preview enrollment';end if;
 if exists(select 1 from public.wantiss_shopping_markets m cross join lateral wantiss_discovery_private.goodies_preview_policy(m.market_id) p where m.is_listed)
 or exists(select 1 from public.wantiss_shopping_markets m cross join (values ('discover'),('search'),('viewMedia')) cap(name) cross join lateral wantiss_discovery_private.discovery_consumer_decision('goodies',m.market_id,cap.name) d where m.is_listed and d.allowed)
 then raise exception 'Preview policy or audience-aware decision opened';end if;
 if exists(select 1 from cron.job where jobname ~* 'discovery|goodies_preview' or command ~* 'wantiss_discovery|claim_goodies_refs|claim_goodies_scopes|reconcile_goodies_batch|prune_discovery_cursors|run_goodies_preview_batch|reconcile_goodies_preview_source')
 then raise exception 'Unexpected discovery scheduler';end if;
 if (select count(*) from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('product','merchant') and adapter_version=1)<>2
 then raise exception 'Expected both version-1 Goodies adapters';end if;
 if (select array_agg(country_code order by country_code) from public.wantiss_shopping_markets where is_listed) is distinct from array['CA','DO','HT','PH','US']::text[]
 then raise exception 'Listed markets differ from approved baseline';end if;
 if exists(select 1 from public.wantiss_shopping_markets market cross join (values ('discover'),('search'),('viewMedia')) cap(name)
 cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',market.market_id,cap.name) d
 where market.is_listed and (d.allowed is distinct from false or d.reason is distinct from 'RELEASE_NOT_APPROVED'))
 then raise exception 'Unapproved capability admitted';end if;
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r')<>16
 or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r' and not c.relrowsecurity)
 then raise exception 'Discovery RLS inventory mismatch';end if;
 if (select count(*) from pg_trigger t join pg_proc p on p.oid=t.tgfoid join pg_namespace n on n.oid=p.pronamespace where not t.tgisinternal and n.nspname='wantiss_discovery_private' and p.proname like 'capture_goodies_%' and t.tgenabled in ('O','A'))<>9
 then raise exception 'Expected nine enabled Goodies source capture triggers';end if;
 foreach v_role in array array['anon','authenticated','service_role'] loop
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r' and
   (has_table_privilege(v_role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(v_role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' and has_function_privilege(v_role,p.oid,'EXECUTE'))
  then raise exception 'Unexpected direct private access for %',v_role;end if;
  foreach v_rpc in array array['wantiss_discovery_context_v1(uuid)','wantiss_discovery_feed_v1(uuid,jsonb)','wantiss_goodies_discovery_route_v1(uuid,text,text,uuid,text)','wantiss_goodies_discovery_admin_v1()','wantiss_goodies_preview_mode_v1(text,uuid)','wantiss_goodies_preview_proof_v1(uuid)'] loop
   if has_function_privilege(v_role,'public.'||v_rpc,'EXECUTE') is distinct from (v_role='authenticated')
   or has_function_privilege(v_role,'private.'||v_rpc,'EXECUTE') is distinct from (v_role='authenticated')
   then raise exception 'Unexpected gateway grant % %',v_role,v_rpc;end if;
  end loop;
 end loop;
 select market_id into strict v_market from public.wantiss_shopping_markets where country_code='HT' and is_listed;
 perform set_config('request.jwt.claims','{}',true);
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claim','',true);
 set local role authenticated;
 v_json:=public.wantiss_discovery_context_v1(v_market);
 if v_json->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Context without session accepted';end if;
 v_json:=public.wantiss_discovery_feed_v1(v_market,jsonb_build_object('v',1,'channel','forYou','contextRevision',repeat('a',64),'limit',20));
 if v_json->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Feed without session accepted';end if;
 v_json:=public.wantiss_discovery_feed_v1(v_market,jsonb_build_object('v',1,'channel','forYou','contextRevision',repeat('a',64),'limit',41));
 if v_json->>'code' is distinct from 'INVALID_REQUEST' then raise exception 'Invalid page limit accepted';end if;
 v_json:=public.wantiss_goodies_discovery_route_v1(v_market,repeat('a',64),'product',gen_random_uuid(),repeat('b',64));
 if v_json->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Route without session accepted';end if;
 begin perform public.wantiss_goodies_discovery_admin_v1();raise exception 'Admin without session accepted';exception when sqlstate '28000' then null;end;
 if public.wantiss_goodies_preview_mode_v1(null,null)->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Mode read without session admitted';end if;
 if public.wantiss_goodies_preview_mode_v1('buyer',gen_random_uuid())->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Mode write without session admitted';end if;
 if public.wantiss_goodies_preview_proof_v1(gen_random_uuid())->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Proof without session admitted';end if;
 reset role;
 if wantiss_discovery_private.run_goodies_preview_batch(v_market,gen_random_uuid(),10,120)->>'status' is distinct from 'CLOSED'
 or wantiss_discovery_private.reconcile_goodies_preview_source(v_market,gen_random_uuid(),'product',null,10)->>'status' is distinct from 'CLOSED'
 then raise exception 'Inactive worker or reconciliation started';end if;
 foreach v_role in array array['anon','authenticated','service_role'] loop
  execute format('set local role %I',v_role);
  begin perform * from wantiss_discovery_private.goodies_media_dimensions;raise exception 'Direct media access';exception when insufficient_privilege then null;end;
  reset role;
 end loop;
end$accept$;
select 'PASS closed-gate baseline, 15 market/capability denials, 16 RLS tables, 9 capture triggers, all private grants, 12 gateway signatures, context/feed/route/admin no-session denial, invalid limit, 3 direct media denials, no preview enrollment or scheduler, no-session mode denial, inactive worker/reconciliation' as result;
