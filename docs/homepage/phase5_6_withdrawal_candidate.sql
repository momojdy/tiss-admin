-- 5.6: explicit source withdrawal/delete synchronization and guarded negative acknowledgement.
-- No new public API, live worker, release, source data mutation, or retention policy.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception '5.6 requires gated empty index without active claims';end if;
end$$;
lock table public.businesses,public.business_features,public.goodies_store_schedules,public.goodies_products in share row exclusive mode;

-- Scrub an explicit withdrawal immediately, atomically with fresh ref generation.
-- Retain only identity/work metadata; mapping FKs cascade from candidate deletion.
-- This helper is private; not a generic client delete endpoint.
create function wantiss_discovery_private.withdraw_goodies_ref(p_kind text,p_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform wantiss_discovery_private.enqueue_goodies_publication(p_kind,p_id);
 delete from wantiss_discovery_private.candidates where feature='goodies' and kind=p_kind and source_id=p_id::text;
end$$;

-- A reason is a definitive structural source withdrawal, not complete eligibility.
-- No price, stock, account restriction, regional or global release decision here.
-- NULL reason means no structural withdrawal established, NOT eligible to publish.
create function wantiss_discovery_private.goodies_withdrawal_state(p_kind text,p_id uuid)
returns table(business_id uuid,scope_token uuid,reason text)
language plpgsql stable security invoker set search_path='' as $$
declare v_business uuid; v_approved boolean; v_live boolean; v_reason text; v_scope uuid;
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null then raise exception 'Invalid withdrawal identity' using errcode='22023';end if;
 -- Restricted RLS visibility cannot establish authoritative absence.
 if pg_catalog.row_security_active('public.goodies_products'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.businesses'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.goodies_store_schedules'::pg_catalog.regclass)
 or pg_catalog.row_security_active('public.business_features'::pg_catalog.regclass) then
   raise exception 'Authoritative source visibility required for withdrawal' using errcode='42501';
 end if;
 if p_kind='product' then
   select p.business_id,p.review_status='approved' and p.is_available into v_business,v_approved from public.goodies_products p where p.id=p_id;
   if not found then return query select null::uuid,null::uuid,'SOURCE_MISSING'::text;return;end if;
   if v_approved is distinct from true then v_reason:='PRODUCT_WITHDRAWN';end if;
 else v_business:=p_id;
 end if;
 select r.token into v_scope from wantiss_discovery_private.scope_revision r where r.scope_type='goodiesMerchant' and r.scope_id=v_business::text;
 if v_reason is null then
   if not exists(select 1 from public.businesses b where b.id=v_business) then v_reason:='BUSINESS_MISSING';
   else
     select s.is_live into v_live from public.goodies_store_schedules s where s.business_id=v_business;
     if not found then v_reason:='STORE_MISSING';
     elsif v_live is distinct from true then v_reason:='STORE_WITHDRAWN';
     elsif not exists(select 1 from public.business_features f where f.business_id=v_business and f.feature='goodies' and f.status='active') then v_reason:='FEATURE_INACTIVE';
     end if;
   end if;
 end if;
 return query select v_business,v_scope,v_reason;
end$$;

create or replace function wantiss_discovery_private.capture_goodies_product_publication()
returns trigger language plpgsql security definer set search_path='' as $$
declare old_relevant boolean:=false; new_relevant boolean:=false;
begin
 if tg_relid<>'public.goodies_products'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op not in ('INSERT','UPDATE') then raise exception 'Invalid product trigger context' using errcode='42501';end if;
 new_relevant:=new.review_status='approved' and new.is_available;
 if tg_op='UPDATE' then
   if new is not distinct from old then return new;end if;
   old_relevant:=(old.review_status='approved' and old.is_available) or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=old.id::text);
   if old.id=new.id then
     if new_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);
     elsif old_relevant then perform wantiss_discovery_private.withdraw_goodies_ref('product',old.id);end if;
   elsif old.id<new.id then
     if old_relevant then perform wantiss_discovery_private.withdraw_goodies_ref('product',old.id);end if;
     if new_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);end if;
   else
     if new_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);end if;
     if old_relevant then perform wantiss_discovery_private.withdraw_goodies_ref('product',old.id);end if;
   end if;
 elsif new_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);
 end if;
 return new;
end$$;

-- Parent scope barrier remains atomic and bounded (no synchronous product fanout).
-- Direct merchant candidate is scrubbed on authoritative withdrawal.
create or replace function wantiss_discovery_private.invalidate_goodies_merchant(p_business uuid,p_capture_merchant boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform wantiss_discovery_private.enqueue_goodies_merchant_scope(p_business);
 if p_capture_merchant or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='merchant' and source_id=p_business::text) then
   if exists(select 1 from wantiss_discovery_private.goodies_withdrawal_state('merchant',p_business) s where s.reason is not null) then
     perform wantiss_discovery_private.withdraw_goodies_ref('merchant',p_business);
   else perform wantiss_discovery_private.enqueue_goodies_publication('merchant',p_business);end if;
 end if;
end$$;

-- OLD identity only; source writer already passed existing grants/RLS/domain checks.
create function wantiss_discovery_private.capture_goodies_product_delete()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_relid<>'public.goodies_products'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op<>'DELETE' then raise exception 'Invalid product deletion context' using errcode='42501';end if;
 if (old.review_status='approved' and old.is_available) or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=old.id::text) then
   perform wantiss_discovery_private.withdraw_goodies_ref('product',old.id);
 end if;
 return old;
end$$;
create function wantiss_discovery_private.capture_goodies_store_delete()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_relid<>'public.goodies_store_schedules'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op<>'DELETE' then raise exception 'Invalid store deletion context' using errcode='42501';end if;
 if old.is_live or exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=old.business_id::text) or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='merchant' and source_id=old.business_id::text) then
   perform wantiss_discovery_private.invalidate_goodies_merchant(old.business_id,old.is_live);
 end if;
 return old;
end$$;
create function wantiss_discovery_private.capture_goodies_activation_delete()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_relid<>'public.business_features'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op<>'DELETE' then raise exception 'Invalid activation deletion context' using errcode='42501';end if;
 if old.feature='goodies' and (old.status='active' or exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=old.business_id::text) or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='merchant' and source_id=old.business_id::text)) then
   perform wantiss_discovery_private.invalidate_goodies_merchant(old.business_id,false);
 end if;
 return old;
end$$;
-- BEFORE parent delete obtains scope then merchant ref before FK cascade child refs.
-- Source rollback also rolls back the barrier. Child triggers still handle cascades.
create function wantiss_discovery_private.capture_goodies_business_delete()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_relid<>'public.businesses'::pg_catalog.regclass or tg_when<>'BEFORE' or tg_level<>'ROW' or tg_op<>'DELETE' then raise exception 'Invalid business deletion context' using errcode='42501';end if;
 if exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=old.id::text)
 or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='merchant' and source_id=old.id::text)
 or exists(select 1 from public.business_features where business_id=old.id and feature='goodies' and status='active')
 or exists(select 1 from public.goodies_store_schedules where business_id=old.id and is_live) then
   perform wantiss_discovery_private.enqueue_goodies_merchant_scope(old.id);
   if exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='merchant' and source_id=old.id::text)
   or exists(select 1 from public.goodies_store_schedules where business_id=old.id and is_live) then
     perform wantiss_discovery_private.withdraw_goodies_ref('merchant',old.id);
   end if;
 end if;
 return old;
end$$;
create trigger zz_wantiss_discovery_goodies_product_delete after delete on public.goodies_products for each row execute function wantiss_discovery_private.capture_goodies_product_delete();
create trigger zz_wantiss_discovery_goodies_store_delete after delete on public.goodies_store_schedules for each row execute function wantiss_discovery_private.capture_goodies_store_delete();
create trigger zz_wantiss_discovery_goodies_activation_delete after delete on public.business_features for each row execute function wantiss_discovery_private.capture_goodies_activation_delete();
create trigger aa_wantiss_discovery_goodies_business_delete before delete on public.businesses for each row execute function wantiss_discovery_private.capture_goodies_business_delete();

-- Positive barrier from 5.5 additionally rejects explicit structural withdrawal.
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
 return v_current.business_id=p_business and v_current.scope_token=p_scope and v_current.source_revision=p_revision
   and exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind=p_kind and source_id=p_id::text and lease_until>pg_catalog.clock_timestamp());
end$$;

-- Negative finalization performs its own authoritative read (no caller-provided
-- "missing" flag). Source errors propagate, never convert to absence.
-- Lock order adapter -> existing scope -> ref; no source row locks.
-- READ COMMITTED required for fresh post-lock source snapshot; any concurrent
-- publication waiting for these locks subsequently creates a fresh dirty generation.
create function wantiss_discovery_private.finish_goodies_withdrawal(p_kind text,p_id uuid,p_token uuid,p_claim uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare v_before record;v_after record;
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null then return false;end if;
 if pg_catalog.current_setting('transaction_isolation')<>'read committed' then raise exception 'Withdrawal finalization requires READ COMMITTED' using errcode='25001';end if;
 perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind=p_kind and enabled for share;
 if not found then return false;end if;
 select * into strict v_before from wantiss_discovery_private.goodies_withdrawal_state(p_kind,p_id);
 if v_before.reason is null then return false;end if;
 if v_before.scope_token is not null then
   perform 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=v_before.business_id::text and token=v_before.scope_token for share;
   if not found then return false;end if;
 end if;
 perform 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp() for update;
 if not found then return false;end if;
 select * into strict v_after from wantiss_discovery_private.goodies_withdrawal_state(p_kind,p_id);
 if v_after.reason is null or v_before.business_id is distinct from v_after.business_id or v_before.scope_token is distinct from v_after.scope_token then return false;end if;
 delete from wantiss_discovery_private.candidates where feature='goodies' and kind=p_kind and source_id=p_id::text;
 update wantiss_discovery_private.ref_work set dirty=false,claim_token=null,lease_until=null,last_error_code=null,completed_at=pg_catalog.clock_timestamp()
 where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp();
 if not found then raise exception 'Withdrawal lease expired during completion' using errcode='40001';end if;
 return true;
end$$;

-- Internal structural guard for future read path: fail closed on dirty refs,
-- stale source/scope revisions, disabled adapters and explicit withdrawal.
-- Not a public retrieval or complete merchant/market/availability permission.
create function wantiss_discovery_private.goodies_candidate_is_current(p_kind text,p_id uuid)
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
     and exists(select 1 from wantiss_discovery_private.candidate_scopes d where (d.feature,d.kind,d.source_id)=(c.feature,c.kind,c.source_id)
       and d.scope_type='goodiesMerchant' and d.scope_id=r.business_id::text and d.scope_token=r.scope_token)
     and not exists(select 1 from wantiss_discovery_private.candidate_scopes d left join wantiss_discovery_private.scope_revision x using(scope_type,scope_id)
       where (d.feature,d.kind,d.source_id)=(c.feature,c.kind,c.source_id) and x.token is distinct from d.scope_token)
 ),false)
$$;

-- Pending source identities from 5.4/5.5 are deliberately retained. No automatic
-- tombstone purge or retention duration until reconciled under 5.16.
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
