-- Phase 3: private durable jobs, provider attempts and source cache. No dispatch, schedule or enablement.
create table wantiss_import_private.source_snapshots (
 id uuid primary key default gen_random_uuid(),
 platform text not null check(platform in ('taobao','1688')),
 source_product_id text not null check(source_product_id ~ '^[0-9]{1,32}$'),
 adapter text not null check(adapter in ('taobao_v1','1688_primary_v1','1688_fallback_v1')),
 provider_run_id text not null unique check(provider_run_id ~ '^[A-Za-z0-9]{8,64}$'),
 provider_build_id text not null check(provider_build_id ~ '^[A-Za-z0-9]{8,64}$'),
 contract_version integer not null default 1 check(contract_version=1),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=2097152),
 fetched_at timestamptz not null default now(),
 expires_at timestamptz not null check(expires_at>fetched_at)
);
create index import_snapshot_lookup on wantiss_import_private.source_snapshots(platform,source_product_id,contract_version,fetched_at desc);
create table wantiss_import_private.jobs (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id),
 requested_by uuid references auth.users(id) on delete set null,
 operation_key uuid not null,
 platform text not null check(platform in ('taobao','1688')),
 source_product_id text not null check(source_product_id ~ '^[0-9]{1,32}$'),
 destination_feature text not null default 'general' check(destination_feature='general'),
 reservation_id uuid not null unique references wantiss_import_private.reservations(id),
 snapshot_id uuid references wantiss_import_private.source_snapshots(id),
 state text not null default 'queued' check(state in ('queued','dispatching','running','reconcile','ready','failed','cancelled')),
 attempt_no integer not null default 1 check(attempt_no between 1 and 2),
 cache_hit boolean not null default false,
 cancellation_requested boolean not null default false,
 lease_token uuid, lease_until timestamptz,
 next_action_at timestamptz not null default now(),
 error_code text check(error_code in ('dispatch_uncertain','cost_unknown','provider_unavailable','provider_failed','source_invalid','no_result','access_changed','cancelled','queue_expired','cost_overrun')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(business_id,operation_key),
 check((state='ready')=(snapshot_id is not null)),
 check((lease_token is null)=(lease_until is null))
);
-- No second paid source run while any business has unresolved work for that source.
create unique index import_one_active_source on wantiss_import_private.jobs(platform,source_product_id)
 where state in ('queued','dispatching','running','reconcile');
create index import_job_due on wantiss_import_private.jobs(next_action_at,created_at) where state in ('queued','dispatching','running');
create index import_job_tenant on wantiss_import_private.jobs(business_id,created_at desc,id);
create index import_job_actor on wantiss_import_private.jobs(requested_by);
create index import_job_snapshot on wantiss_import_private.jobs(snapshot_id);
create table wantiss_import_private.attempts (
 job_id uuid not null references wantiss_import_private.jobs(id),
 attempt_no integer not null check(attempt_no between 1 and 2),
 adapter text not null check(adapter in ('taobao_v1','1688_primary_v1','1688_fallback_v1')),
 cost_cap_microusd bigint not null check(cost_cap_microusd>0 and cost_cap_microusd<=1000000),
 state text not null check(state in ('dispatching','running','uncertain','finished')),
 provider_run_id text unique check(provider_run_id ~ '^[A-Za-z0-9]{8,64}$'),
 provider_build_id text check(provider_build_id ~ '^[A-Za-z0-9]{8,64}$'),
 actual_cost_microusd bigint check(actual_cost_microusd between 0 and 1000000000000),
 outcome text check(outcome in ('success','provider_failed','source_invalid','no_result','cancelled','access_changed','cost_overrun')),
 dispatched_at timestamptz not null default now(), dispatch_authorized_at timestamptz, poll_count integer not null default 0 check(poll_count between 0 and 12), finished_at timestamptz,
 primary key(job_id,attempt_no),
 check((state='finished')=(actual_cost_microusd is not null and finished_at is not null and outcome is not null))
);
alter table wantiss_import_private.source_snapshots enable row level security;
alter table wantiss_import_private.jobs enable row level security;
alter table wantiss_import_private.attempts enable row level security;
revoke all on wantiss_import_private.source_snapshots,wantiss_import_private.jobs,wantiss_import_private.attempts from public,anon,authenticated,service_role;

-- Registry hard ceilings (USD micros), not configured spend or permission. Never supplied by the client.
create function wantiss_import_private.adapter_for(p_platform text,p_attempt int) returns text
language sql immutable set search_path='' as $$
 select case when p_platform='taobao' and p_attempt=1 then 'taobao_v1'
 when p_platform='1688' and p_attempt=1 then '1688_primary_v1'
 when p_platform='1688' and p_attempt=2 then '1688_fallback_v1' end
$$;
create function wantiss_import_private.adapter_cap(p_adapter text) returns bigint
language sql immutable set search_path='' as $$
 select case p_adapter when 'taobao_v1' then 10000 when '1688_primary_v1' then 10000 when '1688_fallback_v1' then 15000 end::bigint
$$;
-- Check admission again before dispatch/continuation; termination always allowed.
create function wantiss_import_private.job_authorized(p_job uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from wantiss_import_private.jobs j
 join wantiss_import_private.reservations r on r.id=j.reservation_id
 join wantiss_import_private.quota_periods q on q.id=r.quota_period_id
 join wantiss_import_private.access a on a.business_id=j.business_id
 join wantiss_import_private.settings s on s.singleton
 where j.id=p_job and r.state='reserved' and not j.cancellation_requested
 and wantiss_import_private.member_allowed(j.business_id,j.requested_by,false)
 and a.status='approved' and j.platform=any(a.platforms)
 and exists(select 1 from public.business_features f where f.business_id=j.business_id and f.feature='general' and f.status='active')
 and s.imports_enabled and ((j.platform='taobao' and s.taobao_enabled) or (j.platform='1688' and s."1688_enabled"))
 and r.cost_cap_microusd<=s.max_operation_cost_microusd
 and q.revoked_at is null and q.ends_at>now()
 and (q.source='trial' or exists(select 1 from wantiss_import_private.subscriptions sub
 where sub.id=q.subscription_id and sub.state='active' and sub.verified_at is not null and sub.period_start<=now() and sub.period_end>now()
 and q.starts_at>=sub.period_start and q.ends_at<=sub.period_end)))
$$;
create function wantiss_import_private.job_view(j wantiss_import_private.jobs) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',j.id,'platform',j.platform,'source_product_id',j.source_product_id,'destination_feature',j.destination_feature,
 'state',j.state,'cache_hit',j.cache_hit,'cancellation_requested',j.cancellation_requested,'error_code',j.error_code,
 'created_at',j.created_at,'updated_at',j.updated_at)
$$;
-- Canonical product IDs only. The server adapter never fetches or forwards a user-supplied URL.
create function public.wantiss_import_start_job(p_business_id uuid,p_operation_key uuid,p_platform text,p_source_product_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j wantiss_import_private.jobs%rowtype; s wantiss_import_private.source_snapshots%rowtype; r uuid; cap bigint;
begin
 if not wantiss_import_private.member_allowed(p_business_id,auth.uid(),false) then raise exception 'IMPORT_NOT_AUTHORIZED' using errcode='42501'; end if;
 if p_operation_key is null or p_platform is null or p_platform not in ('taobao','1688') or p_source_product_id is null or p_source_product_id !~ '^[0-9]{1,32}$'
 then raise exception 'IMPORT_INVALID_SOURCE' using errcode='22023'; end if;
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into j from wantiss_import_private.jobs where business_id=p_business_id and operation_key=p_operation_key;
 if found then
  if j.requested_by is distinct from auth.uid() or j.platform<>p_platform or j.source_product_id<>p_source_product_id then raise exception 'IMPORT_IDEMPOTENCY_CONFLICT' using errcode='22023'; end if;
  return wantiss_import_private.job_view(j);
 end if;
 select * into s from wantiss_import_private.source_snapshots where platform=p_platform and source_product_id=p_source_product_id and contract_version=1 and expires_at>now() order by fetched_at desc,id desc limit 1;
 cap:=case when s.id is not null then 0 when p_platform='taobao' then 10000 else 25000 end;
 r:=wantiss_import_private.reserve(p_business_id,auth.uid(),p_operation_key,p_platform,p_source_product_id,'import',1,0,cap);
 if s.id is null and exists(select 1 from wantiss_import_private.jobs where platform=p_platform and source_product_id=p_source_product_id and state in ('queued','dispatching','running','reconcile')) then raise exception 'IMPORT_SOURCE_BUSY' using errcode='55000'; end if;
 if s.id is not null then
  perform wantiss_import_private.settle(r,1,0,0);
  insert into wantiss_import_private.jobs(business_id,requested_by,operation_key,platform,source_product_id,reservation_id,state,snapshot_id,cache_hit)
   values(p_business_id,auth.uid(),p_operation_key,p_platform,p_source_product_id,r,'ready',s.id,true) returning * into j;
 else
  insert into wantiss_import_private.jobs(business_id,requested_by,operation_key,platform,source_product_id,reservation_id)
   values(p_business_id,auth.uid(),p_operation_key,p_platform,p_source_product_id,r) returning * into j;
 end if;
 return wantiss_import_private.job_view(j);
end $$;
create function public.wantiss_import_list_jobs(p_business_id uuid,p_offset integer default 0,p_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not wantiss_import_private.member_allowed(p_business_id,auth.uid(),false) then raise exception 'IMPORT_NOT_AUTHORIZED' using errcode='42501'; end if;
 if p_offset is null or p_offset not between 0 and 100000 or p_limit is null or p_limit not between 1 and 100 then raise exception 'IMPORT_INVALID_PAGE' using errcode='22023'; end if;
 return coalesce((select jsonb_agg(wantiss_import_private.job_view(j) order by j.created_at desc,j.id desc)
 from (select * from wantiss_import_private.jobs where business_id=p_business_id order by created_at desc,id desc offset p_offset limit p_limit) j),'[]'::jsonb);
end $$;
create function public.wantiss_import_cancel_job(p_business_id uuid,p_job_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j wantiss_import_private.jobs%rowtype; cost bigint;
begin
 if not wantiss_import_private.member_allowed(p_business_id,auth.uid(),false) then raise exception 'IMPORT_NOT_AUTHORIZED' using errcode='42501'; end if;
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into j from wantiss_import_private.jobs where id=p_job_id and business_id=p_business_id for update;
 if not found then raise exception 'IMPORT_JOB_NOT_FOUND' using errcode='P0002'; end if;
 if j.state='queued' then
  select coalesce(sum(actual_cost_microusd),0) into cost from wantiss_import_private.attempts where job_id=j.id;
  perform wantiss_import_private.settle(j.reservation_id,0,0,cost);
  update wantiss_import_private.jobs set state='cancelled',error_code='cancelled',cancellation_requested=true,updated_at=now() where id=j.id returning * into j;
 elsif j.state in ('dispatching','running','reconcile') then
  update wantiss_import_private.jobs set cancellation_requested=true,next_action_at=now(),updated_at=now() where id=j.id returning * into j;
 end if;
 return wantiss_import_private.job_view(j);
end $$;

-- Read-only provider manager surface. Never includes raw supplier payload or secret.
create function public.wantiss_import_admin_jobs(p_offset integer default 0,p_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform wantiss_import_private.require_admin('importer.provider.manage','view');
 if p_offset is null or p_offset not between 0 and 100000 or p_limit is null or p_limit not between 1 and 100 then raise exception 'IMPORT_INVALID_PAGE' using errcode='22023'; end if;
 return coalesce((select jsonb_agg(wantiss_import_private.job_view(j) || jsonb_build_object('business_id',j.business_id,'business_name',b.name,'attempt_no',j.attempt_no,
 'reserved_cap_microusd',r.cost_cap_microusd,'actual_cost_microusd',r.actual_cost_microusd,'reservation_state',r.state) order by j.created_at desc,j.id desc)
 from (select * from wantiss_import_private.jobs order by created_at desc,id desc offset p_offset limit p_limit) j
 join public.businesses b on b.id=j.business_id join wantiss_import_private.reservations r on r.id=j.reservation_id),'[]'::jsonb);
end $$;

-- Server-only claim. Stale pre-run dispatch is quarantined, never re-dispatched.
-- One bounded external request group per invocation, no background work in client request.
create function public.wantiss_import_worker_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare j wantiss_import_private.jobs%rowtype; a wantiss_import_private.attempts%rowtype; token uuid:=gen_random_uuid(); cost bigint; adapter_name text;
begin
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into j from wantiss_import_private.jobs where state='dispatching' and lease_until<=now() order by lease_until limit 1 for update;
 if found then
  update wantiss_import_private.attempts set state='uncertain' where job_id=j.id and attempt_no=j.attempt_no and state='dispatching';
  update wantiss_import_private.jobs set state='reconcile',error_code='dispatch_uncertain',updated_at=now() where id=j.id;
  return jsonb_build_object('action','quarantined');
 end if;
 select * into j from wantiss_import_private.jobs where state in ('queued','running') and next_action_at<=now() and (lease_until is null or lease_until<=now())
 order by next_action_at,created_at,id limit 1 for update;
 if not found then return null; end if;
 if j.state='queued' then
  if not wantiss_import_private.job_authorized(j.id) or j.created_at<now()-interval '15 minutes' then
   select coalesce(sum(actual_cost_microusd),0) into cost from wantiss_import_private.attempts where job_id=j.id;
   perform wantiss_import_private.settle(j.reservation_id,0,0,cost);
   update wantiss_import_private.jobs set state=case when j.cancellation_requested then 'cancelled' else 'failed' end,
    error_code=case when j.cancellation_requested then 'cancelled' when j.created_at<now()-interval '15 minutes' then 'queue_expired' else 'access_changed' end,
    lease_token=null,lease_until=null,updated_at=now() where id=j.id;
   return jsonb_build_object('action','closed');
  end if;
  adapter_name:=wantiss_import_private.adapter_for(j.platform,j.attempt_no);
  insert into wantiss_import_private.attempts(job_id,attempt_no,adapter,cost_cap_microusd,state)
   values(j.id,j.attempt_no,adapter_name,wantiss_import_private.adapter_cap(adapter_name),'dispatching') returning * into a;
  update wantiss_import_private.jobs set state='dispatching',lease_token=token,lease_until=now()+interval '90 seconds',updated_at=now() where id=j.id;
  return jsonb_build_object('action','dispatch','job_id',j.id,'lease_token',token,'attempt_no',j.attempt_no,'platform',j.platform,'source_product_id',j.source_product_id,'adapter',a.adapter,'cost_cap_microusd',a.cost_cap_microusd);
 end if;
 select * into a from wantiss_import_private.attempts where job_id=j.id and attempt_no=j.attempt_no;
 if a.state<>'running' or a.provider_run_id is null then raise exception 'IMPORT_JOB_INCONSISTENT' using errcode='55000'; end if;
 if a.poll_count>=12 then
  update wantiss_import_private.attempts set state='uncertain' where job_id=j.id and attempt_no=j.attempt_no;
  update wantiss_import_private.jobs set state='reconcile',error_code='cost_unknown',updated_at=now() where id=j.id;
  return jsonb_build_object('action','quarantined');
 end if;
 update wantiss_import_private.attempts set poll_count=poll_count+1 where job_id=j.id and attempt_no=j.attempt_no;
 update wantiss_import_private.jobs set lease_token=token,lease_until=now()+interval '90 seconds',updated_at=now() where id=j.id;
 return jsonb_build_object('action',case when wantiss_import_private.job_authorized(j.id) then 'poll' else 'abort' end,
 'job_id',j.id,'lease_token',token,'attempt_no',j.attempt_no,'platform',j.platform,'source_product_id',j.source_product_id,'adapter',a.adapter,
 'provider_run_id',a.provider_run_id,'provider_build_id',a.provider_build_id,'cost_cap_microusd',a.cost_cap_microusd);
end $$;

-- Fence pre-dispatch after claim; a worker can settle the zero-cost path if it has not sent any request.
create function public.wantiss_import_worker_can_dispatch(p_job uuid,p_token uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare j wantiss_import_private.jobs%rowtype; cost bigint;
begin
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into j from wantiss_import_private.jobs where id=p_job and lease_token=p_token and state='dispatching' and lease_until>now() for update;
 if not found then return false; end if;
 if exists(select 1 from wantiss_import_private.attempts where job_id=j.id and attempt_no=j.attempt_no and dispatch_authorized_at is not null) then return false; end if;
 if wantiss_import_private.job_authorized(j.id) then
  update wantiss_import_private.attempts set dispatch_authorized_at=now() where job_id=j.id and attempt_no=j.attempt_no and state='dispatching';
  return found;
 end if;
 update wantiss_import_private.attempts set state='finished',actual_cost_microusd=0,outcome='access_changed',finished_at=now() where job_id=j.id and attempt_no=j.attempt_no;
 select coalesce(sum(actual_cost_microusd),0) into cost from wantiss_import_private.attempts where job_id=j.id;
 perform wantiss_import_private.settle(j.reservation_id,0,0,cost);
 update wantiss_import_private.jobs set state=case when j.cancellation_requested then 'cancelled' else 'failed' end,error_code='access_changed',lease_token=null,lease_until=null,updated_at=now() where id=j.id;
 return false;
end $$;
create function public.wantiss_import_worker_record_run(p_job uuid,p_token uuid,p_run text,p_build text) returns boolean
language plpgsql security definer set search_path='' as $$
declare j wantiss_import_private.jobs%rowtype;
begin
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into j from wantiss_import_private.jobs where id=p_job and lease_token=p_token and state in ('dispatching','reconcile') for update;
 if not found then return false; end if;
 update wantiss_import_private.attempts set state='running',provider_run_id=p_run,provider_build_id=p_build where job_id=j.id and attempt_no=j.attempt_no and state in ('dispatching','uncertain') and provider_run_id is null and dispatch_authorized_at is not null and p_run is not null and p_build is not null;
 if not found then return false; end if;
 update wantiss_import_private.jobs set state='running',lease_token=null,lease_until=null,next_action_at=now()+interval '5 seconds',error_code=null,updated_at=now() where id=j.id;
 return true;
end $$;
-- Network ambiguity or unknown final charge: hold reservation and source lock.
create function public.wantiss_import_worker_defer(p_job uuid,p_token uuid,p_uncertain boolean,p_code text) returns boolean
language plpgsql security definer set search_path='' as $$
declare j wantiss_import_private.jobs%rowtype;
begin
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into j from wantiss_import_private.jobs where id=p_job and lease_token=p_token and state in ('dispatching','running') for update;
 if not found then return false; end if;
 if j.state='dispatching' or p_uncertain then
  update wantiss_import_private.attempts set state='uncertain' where job_id=j.id and attempt_no=j.attempt_no;
  update wantiss_import_private.jobs set state='reconcile',error_code=case when j.state='dispatching' then 'dispatch_uncertain' else 'cost_unknown' end,updated_at=now() where id=j.id;
 else
  update wantiss_import_private.jobs set lease_token=null,lease_until=null,next_action_at=now()+interval '30 seconds',error_code=case when p_code='provider_unavailable' then p_code else null end,updated_at=now() where id=j.id;
 end if;
 return true;
end $$;

-- A terminal run with known authoritative total may finish, or consume one bounded fallback.
create function public.wantiss_import_worker_finish(p_job uuid,p_token uuid,p_run text,p_actual bigint,p_outcome text,p_payload jsonb default null) returns text
language plpgsql security definer set search_path='' as $$
declare j wantiss_import_private.jobs%rowtype; a wantiss_import_private.attempts%rowtype; q wantiss_import_private.quota_periods%rowtype;
 r wantiss_import_private.reservations%rowtype; total bigint; snapshot uuid; final_outcome text; allowed boolean;
begin
 if p_actual is null or p_actual not between 0 and 999000000 or p_outcome is null or p_outcome not in ('success','provider_failed','source_invalid','no_result','cancelled') then raise exception 'IMPORT_INVALID_RESULT' using errcode='22023'; end if;
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into j from wantiss_import_private.jobs where id=p_job and lease_token=p_token and lease_until>now() and state='running' for update;
 if not found then return 'stale'; end if;
 select * into a from wantiss_import_private.attempts where job_id=j.id and attempt_no=j.attempt_no and provider_run_id=p_run and state='running';
 if not found then return 'stale'; end if;
 if p_outcome='success' and (p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>2097152 or p_payload->>'platform' is distinct from j.platform or p_payload->>'source_product_id' is distinct from j.source_product_id
 or p_payload->>'adapter' is distinct from a.adapter or jsonb_typeof(p_payload->'data') is distinct from 'object') then raise exception 'IMPORT_INVALID_PAYLOAD' using errcode='22023'; end if;
 select * into r from wantiss_import_private.reservations where id=j.reservation_id;
 allowed:=wantiss_import_private.job_authorized(j.id);
 final_outcome:=case when p_actual>a.cost_cap_microusd then 'cost_overrun' when j.cancellation_requested then 'cancelled' when not allowed then 'access_changed' else p_outcome end;
 update wantiss_import_private.attempts set state='finished',actual_cost_microusd=p_actual,outcome=final_outcome,finished_at=now() where job_id=j.id and attempt_no=j.attempt_no;
 select coalesce(sum(actual_cost_microusd),0) into total from wantiss_import_private.attempts where job_id=j.id;
 if p_actual>a.cost_cap_microusd or total>r.cost_cap_microusd then
  final_outcome:='cost_overrun';
  update wantiss_import_private.settings set imports_enabled=false,updated_at=now() where singleton;
 end if;
 if allowed and final_outcome in ('provider_failed','source_invalid','no_result') and j.platform='1688' and j.attempt_no=1 and total+15000<=r.cost_cap_microusd then
  select * into q from wantiss_import_private.quota_periods where id=r.quota_period_id for update;
  if q.attempt_used<q.attempt_limit then
   update wantiss_import_private.quota_periods set attempt_used=attempt_used+1 where id=q.id;
   update wantiss_import_private.jobs set state='queued',attempt_no=2,lease_token=null,lease_until=null,next_action_at=now(),error_code=null,updated_at=now() where id=j.id;
   return 'fallback_queued';
  end if;
 end if;
 if final_outcome='success' then
  begin
   perform wantiss_import_private.settle(j.reservation_id,1,0,total);
   insert into wantiss_import_private.source_snapshots(platform,source_product_id,adapter,provider_run_id,provider_build_id,payload,expires_at)
    values(j.platform,j.source_product_id,a.adapter,p_run,a.provider_build_id,p_payload,now()+interval '15 minutes') returning id into snapshot;
  exception when insufficient_privilege then final_outcome:='access_changed'; end;
 end if;
 if final_outcome<>'success' then perform wantiss_import_private.settle(j.reservation_id,0,0,total); end if;
 update wantiss_import_private.jobs set state=case when final_outcome='success' then 'ready' when final_outcome='cancelled' then 'cancelled' else 'failed' end,
  snapshot_id=snapshot,error_code=case when final_outcome='success' then null else final_outcome end,lease_token=null,lease_until=null,updated_at=now() where id=j.id;
 return case when final_outcome='success' then 'ready' else final_outcome end;
end $$;

-- Service-only reconciliation of a verified run ID, not a new charge; operator records
-- evidence by matching the exact Apify actor, input, timestamps and account before using it.
create function public.wantiss_import_worker_recover_run(p_job uuid,p_run text,p_build text) returns boolean
language plpgsql security definer set search_path='' as $$
declare j wantiss_import_private.jobs%rowtype;
begin
 perform 1 from wantiss_import_private.settings where singleton for update;
 select * into j from wantiss_import_private.jobs where id=p_job and state='reconcile' for update;
 if not found then return false; end if;
 update wantiss_import_private.attempts set state='running',provider_run_id=p_run,provider_build_id=p_build,poll_count=0
 where job_id=j.id and attempt_no=j.attempt_no and state='uncertain' and dispatch_authorized_at is not null and p_run is not null and p_build is not null and (provider_run_id is null or provider_run_id=p_run);
 if not found then return false; end if;
 update wantiss_import_private.jobs set state='running',lease_token=null,lease_until=null,next_action_at=now(),error_code=null,updated_at=now() where id=j.id;
 return true;
end $$;

revoke all on all functions in schema wantiss_import_private from public,anon,authenticated,service_role;
do $$
declare f record;
begin
 for f in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and (p.proname in ('wantiss_import_start_job','wantiss_import_list_jobs','wantiss_import_cancel_job','wantiss_import_admin_jobs') or p.proname like 'wantiss_import_worker_%') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.sig);
  execute format('grant execute on function %s to %s',f.sig,case when f.proname like 'wantiss_import_worker_%' then 'service_role' else 'authenticated' end);
 end loop;
end $$;
