-- Phase 6.1: acknowledge a merchant whose last published product was
-- withdrawn. Keep existing release, pricing, stock, and checkout rules.
set local lock_timeout='3s';
set local statement_timeout='30s';

create or replace function wantiss_discovery_private.goodies_withdrawal_state(p_kind text,p_id uuid)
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
     -- An explicitly empty published catalogue is a withdrawal. Stock,
     -- hours and price still use their existing separate eligibility checks.
     elsif p_kind='merchant' and not exists(
       select 1 from public.goodies_products p
       where p.business_id=v_business and p.review_status='approved' and p.is_available
     ) then v_reason:='NO_PUBLISHED_PRODUCTS';
     end if;
   end if;
 end if;
 return query select v_business,v_scope,v_reason;
end$$;

create or replace function wantiss_discovery_private.reconcile_goodies_preview_source(p_market uuid,p_business uuid,p_kind text,p_after uuid,p_limit integer)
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
   -- A completed withdrawal with no candidate needs no new claims until the
   -- source is published again. A lingering candidate still needs cleanup.
   if w.completed_at is not null
    and not exists(select 1 from wantiss_discovery_private.candidates c where c.feature='goodies' and c.kind=p_kind and c.source_id=v_id::text)
    and exists(select 1 from wantiss_discovery_private.goodies_withdrawal_state(p_kind,v_id) s where s.reason is not null)
   then continue;end if;
   perform wantiss_discovery_private.enqueue_goodies_publication(p_kind,v_id);v_requeued:=v_requeued+1;
  end if;
 end loop;
 return pg_catalog.jsonb_build_object('status','COMPLETE','scanned',v_count,'requeued',v_requeued,'nextAfter',case when v_more then v_last else null end,'finished',not v_more);
end$$;
