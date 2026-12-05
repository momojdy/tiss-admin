-- Operator-only scheduled operation for the founder-approved PH acceptance window.
-- No migration, new client grants, source writes, release extension or deployment.
-- Exact private revision/session/business IDs are resolved inside the database.
set local lock_timeout='3s';
set local statement_timeout='25s';
do $install$
declare v_market uuid;v_rev uuid;v_business uuid;v_session uuid;v_end timestamptz;v_cmd text;v_job bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended('wantiss-goodies-6-1-ph-schedule',0));
 if auth.uid() is not null or current_setting('transaction_isolation')<>'read committed' then raise exception 'Privileged operator only';end if;
 if exists(select 1 from cron.job where jobname='wantiss-goodies-6-1-ph-restricted-acceptance') then raise exception 'Inspect existing job rather than replace';end if;
 if (select count(*) from wantiss_discovery_private.feature_release_current)<>1
 or (select count(*) from wantiss_discovery_private.goodies_preview_sources)<>1
 or (select count(*) from wantiss_discovery_private.goodies_preview_audience)<>1
 or (select count(*) from wantiss_discovery_private.source_adapters where enabled)<>2 then raise exception 'Unexpected preview scope';end if;
 select m.market_id,c.revision,b.business_id,a.session_id,r.effective_until
 into strict v_market,v_rev,v_business,v_session,v_end
 from wantiss_discovery_private.feature_release_current c
 join wantiss_discovery_private.feature_release_revisions r on (r.feature,r.market_id,r.revision)=(c.feature,c.market_id,c.revision)
 join public.wantiss_shopping_markets m on m.market_id=c.market_id
 join wantiss_discovery_private.goodies_preview_sources b on b.revision=c.revision
 join wantiss_discovery_private.goodies_preview_audience a on a.revision=c.revision
 join wantiss_discovery_private.goodies_preview_session_proof p on p.account_id=a.account_id and p.verified_session_id=a.session_id
 join public.goodies_store_schedules st on st.business_id=b.business_id
 where c.feature='goodies' and m.country_code='PH' and m.is_listed and lower(btrim(st.store_name))='kape aitor'
 and r.lifecycle='internal_preview' and not r.allow_search
 and r.effective_until='2026-12-06 12:36:38.058201+00'::timestamptz
 and r.effective_until>clock_timestamp() and p.verified_at is not null
 and wantiss_discovery_private.goodies_preview_worker_ready(m.market_id,b.business_id)=c.revision;
 v_cmd:=format($job$
do $tick$
declare mk constant uuid:=%L;rev constant uuid:=%L;biz constant uuid:=%L;sess constant uuid:=%L;deadline constant timestamptz:=%L;
 j jsonb;k text;v_same boolean;
begin
 if auth.uid() is not null or current_setting('transaction_isolation')<>'read committed' then raise exception 'Operator-only tick';end if;
 perform set_config('lock_timeout','3s',true);
 select exists(select 1 from wantiss_discovery_private.feature_release_current c join wantiss_discovery_private.feature_release_revisions r on (r.feature,r.market_id,r.revision)=(c.feature,c.market_id,c.revision) where c.feature='goodies' and c.market_id=mk and c.revision=rev and r.lifecycle='internal_preview' and not r.allow_search and r.effective_until=deadline) into v_same;
 if clock_timestamp()>=deadline or not v_same then
  -- The existing release decision expires exactly at deadline. Only disable
  -- these pilot adapters if the same sole release is still current, never
  -- disable a later or unrelated approved policy.
  if v_same and clock_timestamp()>=deadline then
   -- Match the worker's adapter-before-release lock ordering.
   perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('merchant','product') order by kind for update;
   perform 1 from wantiss_discovery_private.feature_release_current where feature='goodies' and market_id=mk and revision=rev for update;
   if found and (select count(*) from wantiss_discovery_private.feature_release_current)=1 then
    update wantiss_discovery_private.source_adapters set enabled=false where feature='goodies' and kind in ('merchant','product') and adapter_version=1 and enabled;
   end if;
  end if;
  if exists(select 1 from cron.job where jobname='wantiss-goodies-6-1-ph-restricted-acceptance') then perform cron.unschedule('wantiss-goodies-6-1-ph-restricted-acceptance');end if;
  return;
 end if;
 if (select count(*) from wantiss_discovery_private.goodies_preview_sources where revision=rev)<>1
 or (select count(*) from wantiss_discovery_private.goodies_preview_audience where revision=rev)<>1
 or not exists(select 1 from wantiss_discovery_private.goodies_preview_sources where revision=rev and business_id=biz)
 or not exists(select 1 from wantiss_discovery_private.goodies_preview_audience where revision=rev and session_id=sess)
 or exists(select 1 from public.wantiss_shopping_markets m cross join (values ('discover'),('search'),('viewMedia')) cap(name) cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,cap.name) d where m.is_listed and d.allowed)
 then raise exception 'Restricted scope/public gate changed';end if;
 -- Business mode, sign-out or revoked buyer access closes the worker.
 if wantiss_discovery_private.goodies_preview_worker_ready(mk,biz) is distinct from rev then return;end if;
 -- Reconciliation and the worker share this transaction. Acquire their
 -- common advisory/adapter/scope locks before either takes a ref-row lock.
 if not pg_try_advisory_xact_lock(hashtextextended('goodies-preview:'||biz::text,651001)) then return;end if;
 perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('merchant','product') and enabled order by kind for share;
 if not exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=biz::text) then
  perform wantiss_discovery_private.enqueue_goodies_merchant_scope(biz);
 end if;
 perform 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=biz::text for share;
 if not found or wantiss_discovery_private.goodies_preview_worker_ready(mk,biz) is distinct from rev then return;end if;
 -- This small pilot refuses larger source sets rather than starving pages.
 if (select count(*) from (select 1 from public.goodies_products where business_id=biz limit 11) s)>10 then raise exception 'Pilot source size exceeds bound';end if;
 foreach k in array array['merchant','product'] loop
  j:=wantiss_discovery_private.reconcile_goodies_preview_source(mk,biz,k,null,10);
  if j->>'status' in ('BUSY','CLOSED') then return;end if;
  if j->>'status' is distinct from 'COMPLETE' or j->>'finished' is distinct from 'true' then raise exception 'Restricted source reconciliation incomplete';end if;
 end loop;
 j:=wantiss_discovery_private.run_goodies_preview_batch(mk,biz,10,120);
 if j->>'status' in ('BUSY','CLOSED') then return;end if;
 if j->>'status' is distinct from 'COMPLETE' or coalesce((j->>'lostLeases')::int,-1)<>0 or coalesce((j->>'retried')::int,-1)<>0 or coalesce((j->>'scopeRetries')::int,-1)<>0 then raise exception 'Restricted batch reported retry or lost lease';end if;
 -- Reverse audit: flag an orphan or wrong merchant, do not guess ownership.
 if exists(select 1 from wantiss_discovery_private.candidates c where c.feature='goodies' and c.release_revision=rev and (c.merchant_source_id<>biz::text or (c.kind='product' and not exists(select 1 from public.goodies_products p where p.id::text=c.source_id and p.business_id=biz)) or (c.kind='merchant' and c.source_id<>biz::text))) then raise exception 'Restricted reverse audit found orphan or foreign candidate';end if;
 -- Bounded pruning only for this exact enrolled session and market.
 delete from wantiss_discovery_private.feed_cursors c where c.token in (
  select x.token from wantiss_discovery_private.feed_cursors x where x.session_id=sess and x.market_id=mk and x.expires_at<=clock_timestamp()
  order by x.expires_at,x.token limit 100 for update skip locked);
end$tick$;
$job$,v_market,v_rev,v_business,v_session,v_end);
 -- Synchronously execute identical tick before registration.
 execute v_cmd;
 v_job:=cron.schedule('wantiss-goodies-6-1-ph-restricted-acceptance','* * * * *','set statement_timeout=''25s'';'||v_cmd);
 if v_job is null then raise exception 'Schedule registration failed';end if;
end$install$;
select jobid,jobname,schedule,active from cron.job where jobname='wantiss-goodies-6-1-ph-restricted-acceptance';
