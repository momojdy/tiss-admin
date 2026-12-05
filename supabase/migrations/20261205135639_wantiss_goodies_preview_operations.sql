-- Read-only internal-pilot health. No scheduler, activation or outbound messages.
set local lock_timeout='3s';
set local statement_timeout='30s';
create function private.wantiss_goodies_preview_operations_v1()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q record;v_market uuid;v_job bigint;v_pinned boolean;v_success timestamptz;v_failed bigint:=0;v_dirty bigint:=0;v_scopes bigint:=0;v_stale bigint:=0;v_foreign bigint:=0;v_state text:='closed';v_until timestamptz;
begin
 perform private.wantiss_goodies_discovery_admin_v1();
 select m.market_id into v_market from public.wantiss_shopping_markets m where m.country_code='PH' and m.is_listed;
 select p.*,r.recorded_at into q from wantiss_discovery_private.goodies_preview_policy(v_market) p
 join wantiss_discovery_private.feature_release_revisions r on r.revision=p.revision;
 v_until:=pg_catalog.now()+interval '30 seconds';
 if found then
  v_until:=least(v_until,q.expires_at);
  select j.jobid,j.active and j.schedule='* * * * *' and pg_catalog.strpos(j.command,pg_catalog.quote_literal(q.revision::text))>0
  into v_job,v_pinned from cron.job j where j.jobname='wantiss-goodies-6-1-ph-restricted-acceptance';
  select max(d.end_time) filter(where d.status='succeeded'),count(*) filter(where d.status='failed')
  into v_success,v_failed from cron.job_run_details d where d.jobid=v_job and d.start_time>=q.recorded_at;
  select count(*) into v_dirty from wantiss_discovery_private.ref_work w
  where w.feature='goodies' and (w.dirty or w.claim_token is not null) and exists(
   select 1 from wantiss_discovery_private.goodies_preview_sources s where s.revision=q.revision and
   ((w.kind='merchant' and w.source_id=s.business_id::text) or (w.kind='product' and exists(select 1 from public.goodies_products p where p.id::text=w.source_id and p.business_id=s.business_id))));
  select count(*) into v_scopes from wantiss_discovery_private.scope_work w where w.scope_type='goodiesMerchant' and (w.dirty or w.claim_token is not null)
  and exists(select 1 from wantiss_discovery_private.goodies_preview_sources s where s.revision=q.revision and s.business_id::text=w.scope_id);
  select count(*) filter(where not wantiss_discovery_private.goodies_candidate_is_current(c.kind,c.source_id::uuid)),
  count(*) filter(where not exists(select 1 from wantiss_discovery_private.goodies_preview_sources s where s.revision=q.revision and s.business_id::text=c.merchant_source_id))
  into v_stale,v_foreign from wantiss_discovery_private.candidates c where c.feature='goodies' and c.release_revision=q.revision;
  if not exists(select 1 from wantiss_discovery_private.goodies_preview_sources s where s.revision=q.revision and wantiss_discovery_private.goodies_preview_worker_ready(v_market,s.business_id)=q.revision) then v_state:='paused';
  elsif not coalesce(v_pinned,false) or v_success is null or v_success<pg_catalog.now()-interval '4 minutes' or v_failed>0 or v_stale>0 or v_foreign>0 then v_state:='attention';
  else v_state:='healthy';end if;
 end if;
 return pg_catalog.jsonb_build_object('v',1,'state',v_state,'failedRuns',v_failed,'dirtyRefs',v_dirty,'dirtyScopes',v_scopes,'staleCandidates',v_stale,'scopeViolations',v_foreign,
 'lastSuccessAt',case when v_success is null then null else wantiss_discovery_private.feed_utc(v_success) end,'serverTime',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(v_until));
end$$;
create function public.wantiss_goodies_preview_operations_v1()
returns jsonb language sql stable security invoker set search_path='' as $$select private.wantiss_goodies_preview_operations_v1()$$;
revoke all on function private.wantiss_goodies_preview_operations_v1(),public.wantiss_goodies_preview_operations_v1() from public,anon,authenticated,service_role;
grant execute on function private.wantiss_goodies_preview_operations_v1(),public.wantiss_goodies_preview_operations_v1() to authenticated;
