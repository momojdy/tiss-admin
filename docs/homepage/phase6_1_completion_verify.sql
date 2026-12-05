-- Phase 6.1 measured-media/editor/operations acceptance snapshot. Operator only.
-- SET LOCAL wantiss.internal_expect_media to off/on for the reviewed current policy.
-- Not a migration, positive release test, scheduler or media measurement.
-- No persistent writes. Expected baseline changes require founder review.
do $accept$
declare v_market uuid; v_role text; v_rpc text; v_json jsonb;
begin
 if coalesce(current_setting('wantiss.internal_expect_media',true),'') not in ('on','off') then raise exception 'Explicit expected media capability required';end if;
 if (select count(*) from wantiss_discovery_private.source_adapters where enabled)<>2
 or (select count(*) from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('product','merchant') and adapter_version=1 and enabled)<>2
 or (select count(*) from wantiss_discovery_private.feature_release_current)<>1
 or (select count(*) from wantiss_discovery_private.goodies_preview_audience a join wantiss_discovery_private.feature_release_current c on c.revision=a.revision)<>1
 or (select count(*) from wantiss_discovery_private.goodies_preview_sources s join wantiss_discovery_private.feature_release_current c on c.revision=s.revision)<>1
 or (select count(*) from wantiss_discovery_private.goodies_preview_session_mode where mode='buyer')<>1
 then raise exception 'Expected exact PH restricted scope';end if;
 if not exists(select 1 from wantiss_discovery_private.feature_release_current c
 join wantiss_discovery_private.feature_release_revisions r using(feature,market_id,revision)
 join wantiss_discovery_private.goodies_preview_sources s on s.revision=c.revision
 join wantiss_discovery_private.goodies_preview_audience a on a.revision=c.revision
 join wantiss_discovery_private.goodies_preview_session_proof p on p.account_id=a.account_id and p.verified_session_id=a.session_id
 join public.wantiss_shopping_markets m on m.market_id=c.market_id
 join public.goodies_store_schedules st on st.business_id=s.business_id
 where c.feature='goodies' and m.country_code='PH' and lower(btrim(st.store_name))='kape aitor'
 and r.lifecycle='internal_preview' and r.allow_discover and not r.allow_search and r.allow_media=(current_setting('wantiss.internal_expect_media')='on')
 and r.effective_until='2026-12-06 12:36:38.058201+00'::timestamptz and r.effective_until>clock_timestamp()
 and wantiss_discovery_private.goodies_preview_worker_ready(m.market_id,s.business_id)=c.revision)
 then raise exception 'Exact proven PH pilot not current';end if;
 if (select count(*) from wantiss_discovery_private.candidates)<>2
 or exists(select 1 from wantiss_discovery_private.candidates c where c.feature<>'goodies' or not wantiss_discovery_private.goodies_candidate_is_current(c.kind,c.source_id::uuid)
 or not exists(select 1 from wantiss_discovery_private.goodies_preview_sources s where s.revision=c.release_revision and c.merchant_source_id=s.business_id::text))
 or (select count(*) from wantiss_discovery_private.candidate_markets cm join public.wantiss_shopping_markets m on m.market_id=cm.market_id where m.country_code='PH')<>2
 or (select count(*) from wantiss_discovery_private.candidate_markets)<>2
 then raise exception 'Scoped projection inventory mismatch';end if;
 if (select count(*) from wantiss_discovery_private.goodies_media_dimensions)<>1
 or exists(select 1 from wantiss_discovery_private.ref_work where dirty or claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where dirty or claim_token is not null)
 then raise exception 'Expected one measured image and clean queue';end if;
 if exists(select 1 from public.wantiss_shopping_markets m cross join (values ('discover'),('search'),('viewMedia')) cap(name) cross join lateral wantiss_discovery_private.discovery_consumer_decision('goodies',m.market_id,cap.name) d where m.is_listed and d.allowed)
 then raise exception 'No-session decision opened';end if;
 if (select count(*) from cron.job where jobname='wantiss-goodies-6-1-ph-restricted-acceptance' and active and schedule='* * * * *')<>1
 or not exists(select 1 from cron.job j join cron.job_run_details d using(jobid) where j.jobname='wantiss-goodies-6-1-ph-restricted-acceptance' and d.status='succeeded')
 or exists(select 1 from cron.job j join cron.job_run_details d using(jobid) where j.jobname='wantiss-goodies-6-1-ph-restricted-acceptance' and d.status='failed')
 then raise exception 'Scheduled pilot health not accepted';end if;
 if (select array_agg(country_code order by country_code) from public.wantiss_shopping_markets where is_listed) is distinct from array['CA','DO','HT','PH','US']::text[]
 then raise exception 'Listed markets differ from approved baseline';end if;
 if exists(select 1 from public.wantiss_shopping_markets market cross join (values ('discover'),('search'),('viewMedia')) cap(name)
 cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',market.market_id,cap.name) d
 where market.is_listed and (d.allowed is distinct from false or d.reason is distinct from (case when market.country_code='PH' then 'PREVIEW_ONLY' else 'RELEASE_NOT_APPROVED' end)))
 then raise exception 'Unapproved capability admitted';end if;
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r')<>16
 or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r' and not c.relrowsecurity)
 then raise exception 'Discovery RLS inventory mismatch';end if;
 if (select count(*) from pg_trigger t join pg_proc p on p.oid=t.tgfoid join pg_namespace n on n.oid=p.pronamespace where not t.tgisinternal and n.nspname='wantiss_discovery_private' and p.proname like 'capture_goodies_%' and t.tgenabled in ('O','A'))<>9
 then raise exception 'Expected nine enabled Goodies source capture triggers';end if;
 foreach v_role in array array['anon','authenticated','service_role'] loop
  if has_schema_privilege(v_role,'wantiss_discovery_private','usage') then raise exception 'Unexpected private schema access';end if;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r' and
   (has_table_privilege(v_role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or has_any_column_privilege(v_role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' and has_function_privilege(v_role,p.oid,'EXECUTE'))
  then raise exception 'Unexpected direct private access for %',v_role;end if;
  foreach v_rpc in array array['wantiss_discovery_context_v1(uuid)','wantiss_discovery_feed_v1(uuid,jsonb)','wantiss_goodies_discovery_route_v1(uuid,text,text,uuid,text)','wantiss_goodies_discovery_admin_v1()','wantiss_goodies_preview_mode_v1(text,uuid)','wantiss_goodies_preview_proof_v1(uuid)','wantiss_goodies_discovery_editor_v1(uuid)','wantiss_goodies_preview_operations_v1()'] loop
   if has_function_privilege(v_role,'public.'||v_rpc,'EXECUTE') is distinct from (v_role='authenticated')
   or has_function_privilege(v_role,'private.'||v_rpc,'EXECUTE') is distinct from (v_role='authenticated')
   then raise exception 'Unexpected gateway grant % %',v_role,v_rpc;end if;
  end loop;
 end loop;
 select market_id into strict v_market from public.wantiss_shopping_markets where country_code='PH' and is_listed;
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
 begin perform public.wantiss_goodies_discovery_editor_v1(v_market);raise exception 'Editor without session accepted';exception when sqlstate '28000' then null;end;
 begin perform public.wantiss_goodies_preview_operations_v1();raise exception 'Operations without session accepted';exception when sqlstate '28000' then null;end;
 if public.wantiss_goodies_preview_mode_v1(null,null)->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Mode read without session admitted';end if;
 if public.wantiss_goodies_preview_mode_v1('buyer',gen_random_uuid())->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Mode write without session admitted';end if;
 if public.wantiss_goodies_preview_proof_v1(gen_random_uuid())->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Proof without session admitted';end if;
 reset role;
 if wantiss_discovery_private.run_goodies_preview_batch(v_market,gen_random_uuid(),10,120)->>'status' is distinct from 'CLOSED'
 or wantiss_discovery_private.reconcile_goodies_preview_source(v_market,gen_random_uuid(),'product',null,10)->>'status' is distinct from 'CLOSED'
 then raise exception 'Unapproved worker or reconciliation started';end if;
 foreach v_role in array array['anon','authenticated','service_role'] loop
  execute format('set local role %I',v_role);
  begin perform * from wantiss_discovery_private.goodies_media_dimensions;raise exception 'Direct media access';exception when insufficient_privilege then null;end;
  reset role;
 end loop;
end$accept$;
select 'PASS exact PH pilot, two current candidates, 15 public and 15 no-session capability denials, 16 RLS tables, 9 triggers, 16 gateway signatures, unauthenticated RPC and foreign worker denial, registered measured image, editor/operations denial, healthy scheduler and empty queue' as result;
