-- 5.11: discovery-only slice of the 0.7 release registry. NO approval seeded.
-- Do not gate existing domain operations or merchant activation here.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception '5.11 requires gated empty index without active claims';end if;
end$$;

create function wantiss_discovery_private.is_discovery_feature(p_feature text)
returns boolean language sql immutable security invoker set search_path='' as $$
 select coalesce(p_feature collate "C" in ('goodies','woulib','services','globiz','konsoliss','stayz','flyz','habita','rideza','frenzies','artsLits','streamz','gatherz','glowz','prezo','topup','dealz','bidz','lutz','sourcingPlus'),false)
$$;

-- One immutable revision stream per canonical feature and market. No
-- automatic approval or current pointer from CMS, activation, adapter enable,
-- staff grant, device build or seed data. Deliberately no client write API.
-- Historical revisions keep the market UUID even if its catalogue row is
-- deleted; effective pointers are removed by FK cascade. No source data FK.
create table wantiss_discovery_private.feature_release_revisions (
 revision uuid primary key default gen_random_uuid(),
 feature text collate "C" not null check(wantiss_discovery_private.is_discovery_feature(feature)),
 market_id uuid not null,
 revision_number bigint not null check(revision_number>0),
 lifecycle text not null check(lifecycle in ('planned','development','internal_preview','limited_release','released','retired')),
 operational_state text not null check(operational_state in ('normal','degraded','maintenance','emergency_stop')),
 allow_discover boolean not null default false,
 allow_search boolean not null default false,
 allow_media boolean not null default false,
 contract_version integer not null check(contract_version>0),
 effective_from timestamptz not null check(isfinite(effective_from)),
 effective_until timestamptz check(effective_until is null or (isfinite(effective_until) and effective_until>effective_from)),
 approval_ref text,
 evidence_ref text,
 recorded_at timestamptz not null default clock_timestamp(),
 reason text not null check(char_length(btrim(reason)) between 1 and 500),
 check(approval_ref is null or char_length(btrim(approval_ref)) between 1 and 512),
 check(evidence_ref is null or char_length(btrim(evidence_ref)) between 1 and 512),
 check(lifecycle not in ('limited_release','released') or (approval_ref is not null and evidence_ref is not null)),
 unique(feature,market_id,revision_number),
 unique(feature,market_id,revision)
);
create table wantiss_discovery_private.feature_release_current (
 feature text collate "C" not null,
 market_id uuid not null references public.wantiss_shopping_markets(market_id) on delete cascade,
 revision uuid not null,
 primary key(feature,market_id),
 foreign key(feature,market_id,revision) references wantiss_discovery_private.feature_release_revisions(feature,market_id,revision)
);
alter table wantiss_discovery_private.feature_release_revisions enable row level security;
alter table wantiss_discovery_private.feature_release_current enable row level security;
revoke all on wantiss_discovery_private.feature_release_revisions,wantiss_discovery_private.feature_release_current from public,anon,authenticated,service_role;

-- A reviewed future publisher must append new revisions; no restore by
-- rewinding the effective pointer. This is not an approval workflow or
-- permission grant. Owner-level maintenance remains a privileged operation.
create function wantiss_discovery_private.guard_release_revision_immutable()
returns trigger language plpgsql security invoker set search_path='' as $$
begin raise exception 'Release revisions are immutable; append a new revision' using errcode='55000';end$$;
create trigger release_revision_immutable before update or delete on wantiss_discovery_private.feature_release_revisions for each row execute function wantiss_discovery_private.guard_release_revision_immutable();
create function wantiss_discovery_private.guard_release_pointer_forward()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_old bigint;v_new bigint;
begin
 if (new.feature,new.market_id) is distinct from (old.feature,old.market_id) then raise exception 'Release scope is immutable' using errcode='55000';end if;
 if new.revision=old.revision then return new;end if;
 select revision_number into strict v_old from wantiss_discovery_private.feature_release_revisions where revision=old.revision;
 select revision_number into strict v_new from wantiss_discovery_private.feature_release_revisions where revision=new.revision;
 if v_new<=v_old then raise exception 'Release pointer cannot rewind' using errcode='55000';end if;
 return new;
end$$;
create trigger release_pointer_forward before update on wantiss_discovery_private.feature_release_current for each row execute function wantiss_discovery_private.guard_release_pointer_forward();

-- Future candidate writer must store the current policy revision atomically.
-- Existing empty index stays empty. NULL is never a readable candidate.
alter table wantiss_discovery_private.candidates add column release_revision uuid references wantiss_discovery_private.feature_release_revisions(revision);

-- This is ONLY the platform discovery release-policy layer, not customer
-- authorization, device/build admission, route or source capability. No
-- limited-release pilot audience or degraded capability exception until the
-- authoritative cohort/compatible-build controls are implemented. Fail closed.
create function wantiss_discovery_private.discovery_release_decision(p_feature text,p_market uuid,p_capability text)
returns table(allowed boolean,reason text,policy_revision uuid,policy_expires_at timestamptz)
language plpgsql stable security invoker set search_path='' as $$
declare r wantiss_discovery_private.feature_release_revisions%rowtype;v_reason text;
begin
 if not wantiss_discovery_private.is_discovery_feature(p_feature) or p_capability is null or p_capability not in ('discover','search','viewMedia') then
  return query select false,'NOT_FOUND'::text,null::uuid,null::timestamptz;return;
 end if;
 if pg_catalog.row_security_active('public.wantiss_shopping_markets'::pg_catalog.regclass)
 or pg_catalog.row_security_active('wantiss_discovery_private.feature_release_revisions'::pg_catalog.regclass)
 or pg_catalog.row_security_active('wantiss_discovery_private.feature_release_current'::pg_catalog.regclass) then raise exception 'Authoritative release visibility required' using errcode='42501';end if;
 if p_market is null or not exists(select 1 from public.wantiss_shopping_markets m where m.market_id=p_market and m.is_listed) then
  return query select false,'MARKET_UNAVAILABLE'::text,null::uuid,null::timestamptz;return;
 end if;
 select v.* into r from wantiss_discovery_private.feature_release_current c join wantiss_discovery_private.feature_release_revisions v using(feature,market_id,revision)
 where c.feature=p_feature and c.market_id=p_market;
 if not found then return query select false,'RELEASE_NOT_APPROVED'::text,null::uuid,null::timestamptz;return;end if;
 v_reason:=case
 when r.operational_state in ('maintenance','emergency_stop') then 'MAINTENANCE'
 when r.operational_state<>'normal' then 'TEMPORARILY_UNAVAILABLE'
 when r.lifecycle='limited_release' then 'PILOT_ONLY'
 when r.lifecycle='internal_preview' then 'PREVIEW_ONLY'
 when r.lifecycle<>'released' then 'COMING_SOON'
 when r.contract_version<>1 then 'UPDATE_REQUIRED'
 when r.approval_ref is null or r.evidence_ref is null then 'RELEASE_NOT_APPROVED'
 when r.effective_from>pg_catalog.now() or (r.effective_until is not null and r.effective_until<=pg_catalog.now()) then 'RELEASE_NOT_EFFECTIVE'
 when not (case p_capability when 'discover' then r.allow_discover when 'search' then r.allow_search else r.allow_media end) then 'CAPABILITY_DENIED'
 else null end;
 return query select v_reason is null,coalesce(v_reason,'AVAILABLE'),r.revision,r.effective_until;
end$$;

-- Generic candidate projection may support either discovery or search;
-- surface serving MUST additionally test the specific capability.
create function wantiss_discovery_private.discovery_projection_revision(p_feature text,p_market uuid)
returns uuid language sql stable security invoker set search_path='' as $$
 select coalesce((select policy_revision from wantiss_discovery_private.discovery_release_decision(p_feature,p_market,'discover') where allowed),
 (select policy_revision from wantiss_discovery_private.discovery_release_decision(p_feature,p_market,'search') where allowed))
$$;

-- Worker positive guard locks the effective pointer against a concurrent
-- policy switch until transaction end. No market/source-row write lock.
-- Publisher must not lock ref work while holding this pointer; requeue
-- separately in later reconciliation/publication workflow. Recheck wall clock
-- for expiry at finalization; same short transaction for projection+ack.
create function wantiss_discovery_private.lock_discovery_release(p_feature text,p_market uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_revision uuid;v_effective uuid;
begin
 if pg_catalog.current_setting('transaction_isolation')<>'read committed' then raise exception 'Release claim requires READ COMMITTED' using errcode='25001';end if;
 select c.revision into v_revision from wantiss_discovery_private.feature_release_current c where c.feature=p_feature and c.market_id=p_market for share;
 if not found then return null;end if;
 v_effective:=wantiss_discovery_private.discovery_projection_revision(p_feature,p_market);
 if v_effective is distinct from v_revision or not exists(select 1 from wantiss_discovery_private.feature_release_revisions r where r.revision=v_revision and r.effective_from<=pg_catalog.clock_timestamp() and (r.effective_until is null or r.effective_until>pg_catalog.clock_timestamp())) then return null;end if;
 return v_revision;
end$$;

create or replace function wantiss_discovery_private.lock_current_goodies_claim(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_business uuid,p_scope uuid,p_revision text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare v_current record;
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null or p_business is null or p_scope is null or p_revision is null or p_revision !~ '^[0-9a-f]{64}$' then return false;end if;
 perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind=p_kind and enabled for share;
 if not found then return false;end if;
 perform 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text and token=p_scope for share;
 if not found then return false;end if;
 perform 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp() for update;
 if not found then return false;end if;
 select * into v_current from wantiss_discovery_private.goodies_ref_revision(p_kind,p_id);
 if not found then return false;end if;
 if exists(select 1 from wantiss_discovery_private.goodies_withdrawal_state(p_kind,p_id) s where s.reason is not null) then return false;end if;
 if not coalesce((select e.eligible from wantiss_discovery_private.goodies_merchant_eligibility(p_business) e),false) then return false;end if;
 if not coalesce((select g.eligible from wantiss_discovery_private.goodies_regional_eligibility(p_business) g),false) then return false;end if;
 if not coalesce((select e.eligible from wantiss_discovery_private.goodies_availability_at(p_kind,p_id,pg_catalog.now()) e),false) then return false;end if;
 if not wantiss_discovery_private.goodies_price_eligible(p_kind,p_id) then return false;end if;
 if wantiss_discovery_private.lock_discovery_release('goodies',wantiss_discovery_private.goodies_ref_market(p_kind,p_id)) is null then return false;end if;
 return v_current.business_id=p_business and v_current.scope_token=p_scope and v_current.source_revision=p_revision
   and exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind=p_kind and source_id=p_id::text and lease_until>pg_catalog.clock_timestamp());
end$$;

create or replace function wantiss_discovery_private.goodies_candidate_is_current(p_kind text,p_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(exists(
   select 1 from wantiss_discovery_private.candidates c
   join wantiss_discovery_private.ref_work w using(feature,kind,source_id)
   join wantiss_discovery_private.source_adapters a using(feature,kind)
   cross join lateral wantiss_discovery_private.goodies_ref_revision(c.kind,c.source_id::uuid) r
   cross join lateral wantiss_discovery_private.goodies_withdrawal_state(c.kind,c.source_id::uuid) s
   where c.feature='goodies' and c.kind=p_kind and c.source_id=p_id::text
     and a.enabled and c.adapter_version=a.adapter_version and not w.dirty and c.ref_token=w.token
     and c.source_revision=r.source_revision and c.merchant_source_id=r.business_id::text and s.reason is null
     and c.release_revision=wantiss_discovery_private.discovery_projection_revision('goodies',wantiss_discovery_private.goodies_ref_market(c.kind,c.source_id::uuid))
     and wantiss_discovery_private.goodies_price_eligible(c.kind,c.source_id::uuid)
     and coalesce((select e.eligible from wantiss_discovery_private.goodies_availability_at(c.kind,c.source_id::uuid,pg_catalog.now()) e),false)
     and coalesce((select e.eligible from wantiss_discovery_private.goodies_merchant_eligibility(r.business_id) e),false)
     and exists(select 1 from wantiss_discovery_private.goodies_regional_eligibility(r.business_id) g where g.eligible and exists(select 1 from wantiss_discovery_private.candidate_markets cm where (cm.feature,cm.kind,cm.source_id)=(c.feature,c.kind,c.source_id) and cm.market_id=g.market_id) and not exists(select 1 from wantiss_discovery_private.candidate_markets cm where (cm.feature,cm.kind,cm.source_id)=(c.feature,c.kind,c.source_id) and cm.market_id<>g.market_id))
     and exists(select 1 from wantiss_discovery_private.candidate_scopes d where (d.feature,d.kind,d.source_id)=(c.feature,c.kind,c.source_id)
       and d.scope_type='goodiesMerchant' and d.scope_id=r.business_id::text and d.scope_token=r.scope_token)
     and not exists(select 1 from wantiss_discovery_private.candidate_scopes d left join wantiss_discovery_private.scope_revision x using(scope_type,scope_id)
       where (d.feature,d.kind,d.source_id)=(c.feature,c.kind,c.source_id) and x.token is distinct from d.scope_token)
 ),false)
$$;

create or replace function wantiss_discovery_private.retry_goodies_ref(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_error text,p_delay integer)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null or p_error is null or p_error not in ('SOURCE_ERROR','STALE_SOURCE','SCOPE_CHANGED','INVALID_PROJECTION','WORKER_ERROR','MERCHANT_BLOCKED','REGION_BLOCKED','AVAILABILITY_BLOCKED','PRICE_BLOCKED','RELEASE_BLOCKED') or p_delay is null or p_delay not between 1 and 300 then raise exception 'Invalid retry' using errcode='22023';end if;
 update wantiss_discovery_private.ref_work set claim_token=null,lease_until=null,next_attempt_at=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_delay),last_error_code=p_error
 where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp();
 return found;
end$$;

-- New positive writer contract: exact release revision as well as exact
-- market, lease, source and dependency generations. Old positive guard is
-- a necessary layer, never sufficient publication authority.
create function wantiss_discovery_private.lock_current_goodies_release_claim(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_business uuid,p_scope uuid,p_revision text,p_market uuid,p_release uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_release is null or not wantiss_discovery_private.lock_current_goodies_market_claim(p_kind,p_id,p_token,p_claim,p_business,p_scope,p_revision,p_market) then return false;end if;
 return coalesce(wantiss_discovery_private.lock_discovery_release('goodies',p_market)=p_release,false);
end$$;

-- Specific surface gate. p_market remains a server-validated context UUID
-- supplied in 5.12, not a credential. Media is independent and only applies
-- to already current discover/search listings, never raw storage permission.
create function wantiss_discovery_private.goodies_candidate_for_surface(p_kind text,p_id uuid,p_market uuid,p_capability text)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(p_capability in ('discover','search','viewMedia')
 and p_market=wantiss_discovery_private.goodies_ref_market(p_kind,p_id)
 and exists(select 1 from wantiss_discovery_private.discovery_release_decision('goodies',p_market,p_capability) where allowed)
 and wantiss_discovery_private.goodies_candidate_is_current(p_kind,p_id),false)
$$;
create or replace function wantiss_discovery_private.goodies_candidate_for_market(p_kind text,p_id uuid,p_market uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select wantiss_discovery_private.goodies_candidate_for_surface(p_kind,p_id,p_market,'discover')
$$;

revoke all on all functions in schema wantiss_discovery_private from public,anon,authenticated,service_role;
do $$declare role_name text;r record;begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
   if pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','USAGE') or pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','CREATE') then raise exception 'Discovery schema exposed';end if;
   for r in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' loop
     if pg_catalog.has_function_privilege(role_name,r.oid,'EXECUTE') then raise exception 'Discovery function exposed';end if;
   end loop;
   for r in select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='wantiss_discovery_private' and c.relkind='r' loop
     if pg_catalog.has_table_privilege(role_name,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or pg_catalog.has_any_column_privilege(role_name,r.oid,'SELECT,INSERT,UPDATE,REFERENCES') then raise exception 'Discovery table exposed';end if;
   end loop;
 end loop;
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.feature_release_revisions) or exists(select 1 from wantiss_discovery_private.feature_release_current) then raise exception 'Discovery must remain gated without release approvals';end if;
end$$;
