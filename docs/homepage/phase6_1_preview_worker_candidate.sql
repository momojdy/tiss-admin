-- Operator-only bounded internal acceptance worker candidate. NOT installed.
-- No cron schedule, external service, policy approval, enrollment or source writes.
-- Scope is one explicitly designated test merchant in its actual eligible market.
create function wantiss_discovery_private.goodies_preview_worker_ready(p_market uuid,p_business uuid)
returns uuid language sql stable security invoker set search_path='' as $$
 select p.revision from wantiss_discovery_private.goodies_preview_policy(p_market) p
 join wantiss_discovery_private.goodies_preview_sources src on src.revision=p.revision and src.business_id=p_business
 where p.expires_at>pg_catalog.clock_timestamp()
 and exists(select 1 from wantiss_discovery_private.goodies_regional_eligibility(p_business) g where g.eligible and g.market_id=p_market)
 and (select count(*) from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('product','merchant') and enabled)=2
 and exists(select 1 from wantiss_discovery_private.goodies_preview_audience a
 join auth.sessions s on s.id=a.session_id and s.user_id=a.account_id
 join auth.users u on u.id=s.user_id
 where a.revision=p.revision and a.expires_at>pg_catalog.clock_timestamp()
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp())
 and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp())
 and exists(select 1 from public.account_modes m where m.user_id=u.id and m.mode='buyer')
 and not exists(select 1 from public.account_modes m where m.user_id=u.id and m.mode<>'buyer'))
$$;

create function wantiss_discovery_private.run_goodies_preview_batch(p_market uuid,p_business uuid,p_limit integer,p_lease_seconds integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_release uuid;w record;e record;v_expanded integer:=0;v_scope_retries integer:=0;v_claimed integer:=0;v_projected integer:=0;v_withdrawn integer:=0;v_retried integer:=0;v_lost integer:=0;
begin
 if p_market is null or p_business is null or p_limit is null or p_limit not between 1 and 10 or p_lease_seconds is null or p_lease_seconds not between 30 and 300 then raise exception 'Invalid internal worker bounds' using errcode='22023';end if;
 if auth.uid() is not null or pg_catalog.current_setting('transaction_isolation')<>'read committed' then raise exception 'Privileged no-session READ COMMITTED worker required' using errcode='42501';end if;
 v_release:=wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business);
 if v_release is null then return pg_catalog.jsonb_build_object('status','CLOSED');end if;
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('goodies-preview:'||p_business::text,651001)) then return pg_catalog.jsonb_build_object('status','BUSY');end if;
 -- Preserve the source engine's adapter -> scope revision -> work-row lock
 -- ordering before claiming work in this single bounded transaction.
 perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('merchant','product') and enabled order by kind for share;
 if not exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text) then
  perform wantiss_discovery_private.enqueue_goodies_merchant_scope(p_business);
 end if;
 perform 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text for share;
 if not found or wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then return pg_catalog.jsonb_build_object('status','CLOSED');end if;
 -- Claim at most one designated merchant scope; never consume a public or
 -- another merchant's queue entry. Existing expansion validates generation,
 -- token, lease and enabled adapters. All ordinary source triggers remain.
 for w in with picked as (
  select x.scope_type,x.scope_id from wantiss_discovery_private.scope_work x
  where x.scope_type='goodiesMerchant' and x.scope_id=p_business::text and x.dirty and x.next_attempt_at<=pg_catalog.clock_timestamp()
  and (x.lease_until is null or x.lease_until<=pg_catalog.clock_timestamp()) and x.attempts<2147483647
  for update of x skip locked
 ) update wantiss_discovery_private.scope_work x set claim_token=pg_catalog.gen_random_uuid(),lease_until=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_lease_seconds),attempts=x.attempts+1
 from picked p where (x.scope_type,x.scope_id)=(p.scope_type,p.scope_id) returning x.*
 loop
  begin
   if wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then raise exception 'Preview gate changed';end if;
   select * into e from wantiss_discovery_private.expand_goodies_scope(p_business,w.token,w.claim_token,p_limit);
   if not found then raise exception 'Scope claim unavailable';end if;
   v_expanded:=v_expanded+e.processed;
  exception when others then
   if wantiss_discovery_private.retry_goodies_scope(p_business,w.token,w.claim_token,'WORKER_ERROR',30) then v_scope_retries:=v_scope_retries+1;else v_lost:=v_lost+1;end if;
  end;
 end loop;
 if wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then
  return pg_catalog.jsonb_build_object('status','CLOSED','expanded',v_expanded,'scopeRetries',v_scope_retries,'lostLeases',v_lost);
 end if;
 -- Claim only existing source refs owned by this designated business.
 -- Source deletion triggers already remove candidates atomically; orphan
 -- queue cleanup is separate reconciliation/maintenance, not public exposure.
 for w in with picked as (
  select x.feature,x.kind,x.source_id from wantiss_discovery_private.ref_work x join wantiss_discovery_private.source_adapters a using(feature,kind)
  where x.feature='goodies' and a.enabled and x.dirty and x.next_attempt_at<=pg_catalog.clock_timestamp()
  and (x.lease_until is null or x.lease_until<=pg_catalog.clock_timestamp()) and x.attempts<2147483647
  and ((x.kind='merchant' and x.source_id=p_business::text) or
   (x.kind='product' and exists(select 1 from public.goodies_products p where p.business_id=p_business and p.id::text=x.source_id)))
  order by x.next_attempt_at,x.kind,x.source_id limit p_limit for update of x skip locked
 ) update wantiss_discovery_private.ref_work x set claim_token=pg_catalog.gen_random_uuid(),lease_until=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_lease_seconds),attempts=x.attempts+1
 from picked p where (x.feature,x.kind,x.source_id)=(p.feature,p.kind,p.source_id) returning x.*
 loop
  v_claimed:=v_claimed+1;
  begin
   if wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then raise exception 'Preview gate changed';end if;
   if wantiss_discovery_private.finish_goodies_withdrawal(w.kind,w.source_id::uuid,w.token,w.claim_token) then v_withdrawn:=v_withdrawn+1;
   elsif wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then v_projected:=v_projected+1;
   elsif wantiss_discovery_private.retry_goodies_ref(w.kind,w.source_id::uuid,w.token,w.claim_token,'INVALID_PROJECTION',30) then v_retried:=v_retried+1;
   else v_lost:=v_lost+1;end if;
  exception when others then
   if wantiss_discovery_private.retry_goodies_ref(w.kind,w.source_id::uuid,w.token,w.claim_token,'WORKER_ERROR',30) then v_retried:=v_retried+1;else v_lost:=v_lost+1;end if;
  end;
 end loop;
 return pg_catalog.jsonb_build_object('status','COMPLETE','expanded',v_expanded,'scopeRetries',v_scope_retries,'claimed',v_claimed,'projected',v_projected,'withdrawn',v_withdrawn,'retried',v_retried,'lostLeases',v_lost);
end$$;

-- Bounded, source-to-index reconciliation for exactly one test business.
-- A missing ref is inserted without overwriting a concurrent source capture.
-- Existing dirty/leased work is not reset; the normal worker owns its retry.
create function wantiss_discovery_private.reconcile_goodies_preview_source(p_market uuid,p_business uuid,p_kind text,p_after uuid,p_limit integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_release uuid;v_id uuid;v_last uuid;v_count integer:=0;v_requeued integer:=0;v_more boolean:=false;w record;v_added integer;
begin
 if p_market is null or p_business is null or p_kind is null or p_kind not in ('merchant','product') or p_limit is null or p_limit not between 1 and 10 then raise exception 'Invalid preview reconciliation bounds' using errcode='22023';end if;
 if auth.uid() is not null or pg_catalog.current_setting('transaction_isolation')<>'read committed' then raise exception 'Privileged no-session READ COMMITTED worker required' using errcode='42501';end if;
 v_release:=wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business);
 if v_release is null then return pg_catalog.jsonb_build_object('status','CLOSED');end if;
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('goodies-preview:'||p_business::text,651001)) then return pg_catalog.jsonb_build_object('status','BUSY');end if;
 if not exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text) then perform wantiss_discovery_private.enqueue_goodies_merchant_scope(p_business);end if;
 for v_id in select q.id from (
  (select p.id from public.goodies_products p where p_kind='product' and p.business_id=p_business and (p_after is null or p.id>p_after) order by p.id limit p_limit+1)
  union all
  (select s.business_id from public.goodies_store_schedules s where p_kind='merchant' and s.business_id=p_business and (p_after is null or s.business_id>p_after))
 ) q order by q.id limit p_limit+1
 loop
  if v_count=p_limit then v_more:=true;exit;end if;
  if wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then return pg_catalog.jsonb_build_object('status','CLOSED','scanned',v_count,'requeued',v_requeued);end if;
  v_count:=v_count+1;v_last:=v_id;
  select * into w from wantiss_discovery_private.ref_work x where x.feature='goodies' and x.kind=p_kind and x.source_id=v_id::text for update skip locked;
  if not found then
   -- A skipped lock is not a missing source reference.
   if exists(select 1 from wantiss_discovery_private.ref_work x where x.feature='goodies' and x.kind=p_kind and x.source_id=v_id::text) then continue;end if;
   insert into wantiss_discovery_private.ref_work(feature,kind,source_id) values('goodies',p_kind,v_id::text) on conflict(feature,kind,source_id) do nothing;
   get diagnostics v_added=row_count;v_requeued:=v_requeued+v_added;
  elsif not w.dirty and (w.lease_until is null or w.lease_until<=pg_catalog.clock_timestamp()) and not wantiss_discovery_private.goodies_candidate_is_current(p_kind,v_id) then
   perform wantiss_discovery_private.enqueue_goodies_publication(p_kind,v_id);v_requeued:=v_requeued+1;
  end if;
 end loop;
 return pg_catalog.jsonb_build_object('status','COMPLETE','scanned',v_count,'requeued',v_requeued,'nextAfter',case when v_more then v_last else null end,'finished',not v_more);
end$$;
revoke all on function wantiss_discovery_private.goodies_preview_worker_ready(uuid,uuid),wantiss_discovery_private.run_goodies_preview_batch(uuid,uuid,integer,integer),wantiss_discovery_private.reconcile_goodies_preview_source(uuid,uuid,text,uuid,integer) from public,anon,authenticated,service_role;
