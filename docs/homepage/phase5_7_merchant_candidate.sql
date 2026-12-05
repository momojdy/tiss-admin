-- Phase 5.7: Goodies merchant eligibility; use existing commercial authority.
-- No public endpoint, source mutation, automatic store opening or provider activation.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception '5.7 requires gated empty index without active claims';end if;
end$$;
lock table public.businesses,public.business_features,public.goodies_store_schedules,public.goodies_products,public.business_members,public.wantiss_admin_account_restrictions in share row exclusive mode;

-- A merchant decision is only one eligibility layer. No customer authorization,
-- price, inventory, opening-hour, market or release decision. Preserve exact
-- existing store admission semantics: nonrestricted business, not verified-only.
-- Future cache validity must be capped by next_recheck_at; use fresh short
-- transactions with same now() semantics as the existing domain authority.
create function wantiss_discovery_private.goodies_merchant_eligibility(p_business uuid)
returns table(eligible boolean,reason text,next_recheck_at timestamptz)
language plpgsql stable security invoker set search_path='' as $$
declare v_verification text; v_reason text; v_next timestamptz;
begin
 if p_business is null then return query select false,'BUSINESS_MISSING'::text,null::timestamptz;return;end if;
 if pg_catalog.row_security_active('public.businesses'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.business_features'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.goodies_store_schedules'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.business_members'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.wantiss_admin_account_restrictions'::pg_catalog.regclass) then
   raise exception 'Authoritative merchant visibility required' using errcode='42501';
 end if;
 select b.verification into v_verification from public.businesses b where b.id=p_business;
 if not found then v_reason:='BUSINESS_MISSING';
 elsif v_verification='restricted' then v_reason:='BUSINESS_RESTRICTED';
 elsif v_verification is null or v_verification not in ('setup','pending','action','verified') then v_reason:='BUSINESS_STATUS_UNKNOWN';
 elsif not exists(select 1 from public.business_features f where f.business_id=p_business and f.feature='goodies' and f.status='active') then v_reason:='FEATURE_INACTIVE';
 elsif not exists(select 1 from public.goodies_store_schedules s where s.business_id=p_business and s.is_live) then v_reason:='STORE_NOT_LIVE';
 elsif not coalesce(private.goodies_store_accepts_orders(p_business),false) then v_reason:='MERCHANT_BLOCKED';
 end if;
 -- Same owner/admin, scope, status and time-window definitions as admission.
 -- No account IDs, restriction notes, or raw membership data returned or copied.
 -- Include future start/end boundaries conservatively (even overlapping windows).
 select min(t.boundary) into v_next
 from public.business_members bm
 join public.wantiss_admin_account_restrictions r on r.target_user_id=bm.user_id
 cross join lateral (values(r.starts_at),(r.ends_at)) t(boundary)
 where bm.business_id=p_business and bm.role in ('owner','admin')
 and r.scope in ('all','GoodiesMerchant') and r.status='active' and t.boundary>pg_catalog.now();
 return query select v_reason is null,v_reason,v_next;
end$$;

-- Membership changes alter the merchant dependency epoch. Only owner/admin
-- membership changes matter to the current admission rule; no per-product fanout.
-- Source write passes original permissions first. No direct client EXECUTE.
create function wantiss_discovery_private.capture_goodies_membership_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_old uuid;v_new uuid;v_business uuid;
begin
 if tg_relid<>'public.business_members'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op not in ('INSERT','UPDATE','DELETE') then raise exception 'Invalid membership trigger context' using errcode='42501';end if;
 if tg_op='UPDATE' and (old.business_id,old.user_id,old.role) is not distinct from (new.business_id,new.user_id,new.role) then return new;end if;
 if tg_op<>'INSERT' and old.role in ('owner','admin') then v_old:=old.business_id;end if;
 if tg_op<>'DELETE' and new.role in ('owner','admin') then v_new:=new.business_id;end if;
 for v_business in select distinct x.id from (values(v_old),(v_new)) x(id) where x.id is not null order by x.id loop
   if exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=v_business::text)
      or exists(select 1 from public.business_features where business_id=v_business and feature='goodies' and status='active')
      or exists(select 1 from public.goodies_store_schedules where business_id=v_business and is_live) then
     perform wantiss_discovery_private.invalidate_goodies_merchant(v_business,exists(select 1 from public.goodies_store_schedules where business_id=v_business and is_live));
   end if;
 end loop;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
create trigger zz_wantiss_discovery_goodies_membership_change after insert or update or delete on public.business_members for each row execute function wantiss_discovery_private.capture_goodies_membership_change();

-- Restriction rows are NOT copied or fanned out to merchant scopes. Current
-- admission is read directly at every candidate and positive-claim check, even
-- when a scheduled restriction starts/expires without any DML. Temporary block
-- is not definitive withdrawal: retain private hints, never acknowledge absence
-- based on restriction alone. Future worker can retry blocked dirty refs.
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
     and coalesce((select e.eligible from wantiss_discovery_private.goodies_merchant_eligibility(r.business_id) e),false)
     and exists(select 1 from wantiss_discovery_private.candidate_scopes d where (d.feature,d.kind,d.source_id)=(c.feature,c.kind,c.source_id)
       and d.scope_type='goodiesMerchant' and d.scope_id=r.business_id::text and d.scope_token=r.scope_token)
     and not exists(select 1 from wantiss_discovery_private.candidate_scopes d left join wantiss_discovery_private.scope_revision x using(scope_type,scope_id)
       where (d.feature,d.kind,d.source_id)=(c.feature,c.kind,c.source_id) and x.token is distinct from d.scope_token)
 ),false)
$$;

create or replace function wantiss_discovery_private.retry_goodies_ref(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_error text,p_delay integer)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null or p_error is null or p_error not in ('SOURCE_ERROR','STALE_SOURCE','SCOPE_CHANGED','INVALID_PROJECTION','WORKER_ERROR','MERCHANT_BLOCKED') or p_delay is null or p_delay not between 1 and 300 then raise exception 'Invalid retry' using errcode='22023';end if;
 update wantiss_discovery_private.ref_work set claim_token=null,lease_until=null,next_attempt_at=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_delay),last_error_code=p_error
 where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp();
 return found;
end$$;

revoke all on all functions in schema wantiss_discovery_private from public,anon,authenticated,service_role;
do $$declare role_name text; r record;begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
   if pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','USAGE') or pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','CREATE') then raise exception 'Discovery schema exposed';end if;
   for r in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' loop
     if pg_catalog.has_function_privilege(role_name,r.oid,'EXECUTE') then raise exception 'Discovery function exposed';end if;
   end loop;
 end loop;
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Discovery must remain gated';end if;
end$$;
