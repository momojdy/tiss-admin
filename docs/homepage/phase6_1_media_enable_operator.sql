-- Privileged operator only, AFTER measured-byte receipt verification/registration.
-- Append an immutable media-enabled successor for the EXISTING internal pilot.
-- Copy the exact audience/source/deadline; never grant public discovery/search.
-- Caller sets wantiss.internal_media_receipt, wantiss.internal_media_approval,
-- and wantiss.internal_media_expected_end to the reviewed existing deadline.
-- Run the receipt operator in the same transaction first to retain object locks.
do $media$
declare c record;r record;v_biz uuid;v_session uuid;v_job bigint;v_cmd text;v_new uuid;v_end timestamptz;v_approval text;v_receipt jsonb;v_result jsonb;k text;v_count integer;
begin
 if auth.uid() is not null or current_setting('transaction_isolation')<>'read committed' then raise exception 'Privileged operator required';end if;
 perform pg_advisory_xact_lock(hashtextextended('wantiss-goodies-6-1-ph-schedule',0));
 v_end:=nullif(current_setting('wantiss.internal_media_expected_end',true),'')::timestamptz;
 v_approval:=nullif(btrim(current_setting('wantiss.internal_media_approval',true)),'');
 v_receipt:=nullif(current_setting('wantiss.internal_media_receipt',true),'')::jsonb;
 if v_end is null or v_end<=clock_timestamp() or v_approval is null or char_length(v_approval)>512 or coalesce(v_receipt->>'sha256','')!~'^[a-f0-9]{64}$' then raise exception 'Reviewed deadline, approval and verified receipt required';end if;
 if (select count(*) from wantiss_discovery_private.feature_release_current)<>1 then raise exception 'Unexpected pilot policy count';end if;
 select x.*,m.country_code into strict c from wantiss_discovery_private.feature_release_current x join public.wantiss_shopping_markets m using(market_id) where m.is_listed and m.country_code='PH' and x.feature='goodies';
 select * into strict r from wantiss_discovery_private.feature_release_revisions where revision=c.revision;
 if r.lifecycle<>'internal_preview' or r.operational_state<>'normal' or not r.allow_discover or r.allow_search or r.allow_media or r.effective_until is distinct from v_end then raise exception 'Expected current text-only internal policy and unchanged deadline';end if;
 select count(*) into v_count from wantiss_discovery_private.goodies_preview_sources where revision=c.revision;
 if v_count<>1 then raise exception 'Expected exact source scope';end if;
 select business_id into strict v_biz from wantiss_discovery_private.goodies_preview_sources where revision=c.revision;
 select count(*) into v_count from wantiss_discovery_private.goodies_preview_audience where revision=c.revision;
 if v_count<>1 then raise exception 'Expected exact audience';end if;
 select session_id into strict v_session from wantiss_discovery_private.goodies_preview_audience where revision=c.revision;
 if wantiss_discovery_private.goodies_preview_worker_ready(c.market_id,v_biz) is distinct from c.revision then raise exception 'Approved session is not currently Buyer-ready';end if;
 if not exists(select 1 from wantiss_discovery_private.goodies_media_dimensions d join storage.objects o on (d.object_id,d.object_version,d.etag)=(o.id,o.version,o.metadata->>'eTag')
 where d.object_id=(v_receipt->>'object_id')::uuid and d.object_version=v_receipt->>'object_version' and d.etag=v_receipt->>'etag'
 and d.width=(v_receipt->>'width')::integer and d.height=(v_receipt->>'height')::integer and d.verified_at<=clock_timestamp()
 and o.name like v_biz::text||'/goodies/%') then raise exception 'Registered receipt not bound to designated source bytes';end if;
 perform pg_advisory_xact_lock(hashtextextended('goodies-preview:'||v_biz::text,651001));
 perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('merchant','product') and enabled order by kind for share;
 perform 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=v_biz::text for share;
 perform 1 from wantiss_discovery_private.feature_release_current where feature='goodies' and market_id=c.market_id and revision=c.revision for update;
 if not found then raise exception 'Current pilot changed';end if;
 select jobid,command into strict v_job,v_cmd from cron.job where jobname='wantiss-goodies-6-1-ph-restricted-acceptance' and active and schedule='* * * * *';
 if (length(v_cmd)-length(replace(v_cmd,quote_literal(c.revision::text),'')))/length(quote_literal(c.revision::text))<>1 then raise exception 'Expected exactly one pinned policy in current job';end if;
 insert into wantiss_discovery_private.feature_release_revisions(feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
 select r.feature,r.market_id,(select max(x.revision_number)+1 from wantiss_discovery_private.feature_release_revisions x where x.feature=r.feature and x.market_id=r.market_id),r.lifecycle,r.operational_state,r.allow_discover,false,true,r.contract_version,now(),r.effective_until,v_approval,'sha256:'||(v_receipt->>'sha256'),'Measured media for the existing PH pilot; same audience, source, expiry and public/search denial.' returning revision into v_new;
 insert into wantiss_discovery_private.goodies_preview_sources select v_new,business_id from wantiss_discovery_private.goodies_preview_sources where revision=c.revision;
 insert into wantiss_discovery_private.goodies_preview_audience(revision,account_id,session_id,expires_at)
 select v_new,account_id,session_id,expires_at from wantiss_discovery_private.goodies_preview_audience where revision=c.revision;
 update wantiss_discovery_private.feature_release_current set revision=v_new where feature='goodies' and market_id=c.market_id and revision=c.revision;
 v_cmd:=replace(v_cmd,quote_literal(c.revision::text),quote_literal(v_new::text));
 perform cron.alter_job(v_job,command:=v_cmd);
 perform wantiss_discovery_private.enqueue_goodies_merchant_scope(v_biz);
 foreach k in array array['merchant','product'] loop
  v_result:=wantiss_discovery_private.reconcile_goodies_preview_source(c.market_id,v_biz,k,null,10);
  if v_result->>'status' is distinct from 'COMPLETE' or v_result->>'finished' is distinct from 'true' then raise exception 'Media successor reconciliation incomplete';end if;
 end loop;
 v_result:=wantiss_discovery_private.run_goodies_preview_batch(c.market_id,v_biz,10,120);
 if v_result->>'status' is distinct from 'COMPLETE' or coalesce((v_result->>'lostLeases')::integer,-1)<>0 or coalesce((v_result->>'retried')::integer,-1)<>0 then raise exception 'Media successor projection incomplete';end if;
 if exists(select 1 from public.wantiss_shopping_markets m cross join (values('discover'),('search'),('viewMedia')) cap(name) cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,cap.name)d where d.allowed) then raise exception 'Public capability opened';end if;
 if not exists(select 1 from cron.job where jobid=v_job and command=v_cmd and active) then raise exception 'Schedule re-pin failed';end if;
end$media$;
