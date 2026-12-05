-- 5.5: update invalidation and bounded worker protocol. No provider enabled or candidate published.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates) then
 raise exception '5.5 requires gated empty discovery index'; end if;
end$$;
lock table public.businesses,public.business_features,public.goodies_store_schedules,public.goodies_products in share row exclusive mode;

-- Preserve original AFTER triggers, replace their bodies. A change to a previously
-- captured identity must invalidate it even if the final moderation state is pending.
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
     if old_relevant or new_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);end if;
   elsif old.id<new.id then
     if old_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',old.id);end if;
     if new_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);end if;
   else
     if new_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);end if;
     if old_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',old.id);end if;
   end if;
 elsif new_relevant then perform wantiss_discovery_private.enqueue_goodies_publication('product',new.id);
 end if;
 return new;
end$$;

create function wantiss_discovery_private.invalidate_goodies_merchant(p_business uuid,p_capture_merchant boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform wantiss_discovery_private.enqueue_goodies_merchant_scope(p_business);
 if p_capture_merchant or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='merchant' and source_id=p_business::text) then
   perform wantiss_discovery_private.enqueue_goodies_publication('merchant',p_business);
 end if;
end$$;

create or replace function wantiss_discovery_private.capture_goodies_store_publication()
returns trigger language plpgsql security definer set search_path='' as $$
declare old_relevant boolean:=false;
begin
 if tg_relid<>'public.goodies_store_schedules'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op not in ('INSERT','UPDATE') then raise exception 'Invalid store trigger context' using errcode='42501';end if;
 if tg_op='UPDATE' then
   if new is not distinct from old then return new;end if;
   old_relevant:=old.is_live or exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=old.business_id::text);
   if old.business_id=new.business_id then
     if old_relevant or new.is_live then perform wantiss_discovery_private.invalidate_goodies_merchant(new.business_id,new.is_live or old.is_live);end if;
   elsif old.business_id<new.business_id then
     if old_relevant then perform wantiss_discovery_private.invalidate_goodies_merchant(old.business_id,old.is_live);end if;
     if new.is_live then perform wantiss_discovery_private.invalidate_goodies_merchant(new.business_id,true);end if;
   else
     if new.is_live then perform wantiss_discovery_private.invalidate_goodies_merchant(new.business_id,true);end if;
     if old_relevant then perform wantiss_discovery_private.invalidate_goodies_merchant(old.business_id,old.is_live);end if;
   end if;
 elsif new.is_live then perform wantiss_discovery_private.invalidate_goodies_merchant(new.business_id,true);
 end if;
 return new;
end$$;

create or replace function wantiss_discovery_private.capture_goodies_activation()
returns trigger language plpgsql security definer set search_path='' as $$
declare old_relevant boolean:=false; new_relevant boolean:=false;
begin
 if tg_relid<>'public.business_features'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op not in ('INSERT','UPDATE') then raise exception 'Invalid activation trigger context' using errcode='42501';end if;
 new_relevant:=new.feature='goodies' and new.status='active';
 if tg_op='UPDATE' then
   if new is not distinct from old then return new;end if;
   old_relevant:=old.feature='goodies' and (old.status='active' or exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=old.business_id::text));
   if old.business_id=new.business_id then
     if old_relevant or new_relevant then perform wantiss_discovery_private.invalidate_goodies_merchant(new.business_id,false);end if;
   elsif old.business_id<new.business_id then
     if old_relevant then perform wantiss_discovery_private.invalidate_goodies_merchant(old.business_id,false);end if;
     if new_relevant then perform wantiss_discovery_private.invalidate_goodies_merchant(new.business_id,false);end if;
   else
     if new_relevant then perform wantiss_discovery_private.invalidate_goodies_merchant(new.business_id,false);end if;
     if old_relevant then perform wantiss_discovery_private.invalidate_goodies_merchant(old.business_id,false);end if;
   end if;
 elsif new_relevant then perform wantiss_discovery_private.invalidate_goodies_merchant(new.business_id,false);
 end if;
 return new;
end$$;

create function wantiss_discovery_private.capture_goodies_business_update()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if tg_relid<>'public.businesses'::pg_catalog.regclass or tg_when<>'AFTER' or tg_level<>'ROW' or tg_op<>'UPDATE' then raise exception 'Invalid business trigger context' using errcode='42501';end if;
 if new is not distinct from old then return new;end if;
 for v_id in select distinct x.id from (values(old.id),(new.id)) x(id) order by x.id loop
   if exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=v_id::text)
      or exists(select 1 from public.business_features where business_id=v_id and feature='goodies' and status='active')
      or exists(select 1 from public.goodies_store_schedules where business_id=v_id and is_live) then
     perform wantiss_discovery_private.invalidate_goodies_merchant(v_id,exists(select 1 from public.goodies_store_schedules where business_id=v_id and is_live));
   end if;
 end loop;
 return new;
end$$;
create trigger zz_wantiss_discovery_goodies_business_update after update on public.businesses for each row execute function wantiss_discovery_private.capture_goodies_business_update();

-- Internal claims: bounded, server-clock leases, unique claim tokens, retryable dirty work.
-- No role grant or scheduler; disabled adapters make claims return no work.
create function wantiss_discovery_private.claim_goodies_refs(p_limit integer,p_lease_seconds integer)
returns setof wantiss_discovery_private.ref_work language plpgsql security invoker set search_path='' as $$
begin
 if p_limit is null or p_limit not between 1 and 50 or p_lease_seconds is null or p_lease_seconds not between 1 and 300 then raise exception 'Invalid claim bounds' using errcode='22023';end if;
 return query with picked as (
   select w.feature,w.kind,w.source_id from wantiss_discovery_private.ref_work w join wantiss_discovery_private.source_adapters a using(feature,kind)
   where w.feature='goodies' and a.enabled and w.dirty and w.next_attempt_at<=pg_catalog.clock_timestamp()
     and (w.lease_until is null or w.lease_until<=pg_catalog.clock_timestamp())
     and w.attempts<2147483647
   order by w.next_attempt_at,w.feature,w.kind,w.source_id limit p_limit for update of w skip locked
 ) update wantiss_discovery_private.ref_work w
 set claim_token=pg_catalog.gen_random_uuid(),lease_until=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_lease_seconds),attempts=w.attempts+1
 from picked p where (w.feature,w.kind,w.source_id)=(p.feature,p.kind,p.source_id) returning w.*;
end$$;

create function wantiss_discovery_private.retry_goodies_ref(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_error text,p_delay integer)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or p_token is null or p_claim is null or p_error is null or p_error not in ('SOURCE_ERROR','STALE_SOURCE','SCOPE_CHANGED','INVALID_PROJECTION','WORKER_ERROR') or p_delay is null or p_delay not between 1 and 300 then raise exception 'Invalid retry' using errcode='22023';end if;
 update wantiss_discovery_private.ref_work set claim_token=null,lease_until=null,next_attempt_at=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_delay),last_error_code=p_error
 where feature='goodies' and kind=p_kind and source_id=p_id::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp();
 return found;
end$$;

-- Snapshot returns only opaque revision, merchant identity and scope token. No source
-- row payload, permission or eligibility claim. Exclude known private contact/review
-- fields from fingerprint; ordinary row change still invalidates via trigger.
create function wantiss_discovery_private.goodies_ref_revision(p_kind text,p_id uuid)
returns table(business_id uuid,source_revision text,scope_token uuid)
language sql stable security invoker set search_path='' as $$
 with src as (
   select p.business_id,pg_catalog.to_jsonb(p)-array['review_note','reviewed_by']::text[] as payload
   from public.goodies_products p where p_kind='product' and p.id=p_id
   union all
   select s.business_id,null::jsonb from public.goodies_store_schedules s where p_kind='merchant' and s.business_id=p_id
 )
 select x.business_id,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
   x.payload,
   pg_catalog.to_jsonb(s)-array['phone','email','address','store_latitude','store_longitude']::text[],
   pg_catalog.to_jsonb(b)-array['phone','phone_country','email','address','vendor_id']::text[],
   pg_catalog.to_jsonb(f)
 )::text,'UTF8')),'hex'),r.token
 from src x join public.businesses b on b.id=x.business_id
 left join public.goodies_store_schedules s on s.business_id=x.business_id
 left join public.business_features f on f.business_id=x.business_id and f.feature='goodies'
 join wantiss_discovery_private.scope_revision r on r.scope_type='goodiesMerchant' and r.scope_id=x.business_id::text
$$;

-- CAS barrier, not an acknowledgement or a candidate writer. Future adapter must
-- call in SAME transaction as candidate/mapping write and acknowledgement; lock
-- adapter -> scope revision -> ref, never lock source rows in the worker.
create function wantiss_discovery_private.lock_current_goodies_claim(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_business uuid,p_scope uuid,p_revision text)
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
 return v_current.business_id=p_business and v_current.scope_token=p_scope and v_current.source_revision=p_revision
   and exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind=p_kind and source_id=p_id::text and lease_until>pg_catalog.clock_timestamp());
end$$;

-- Merchant scope processing uses bounded keyset expansion, not synchronous fanout
-- in vendor/admin transactions. Only when BOTH Goodies adapters are enabled.
create function wantiss_discovery_private.claim_goodies_scopes(p_limit integer,p_lease_seconds integer)
returns setof wantiss_discovery_private.scope_work language plpgsql security invoker set search_path='' as $$
begin
 if p_limit is null or p_limit not between 1 and 50 or p_lease_seconds is null or p_lease_seconds not between 1 and 300 then raise exception 'Invalid claim bounds' using errcode='22023';end if;
 if (select count(*) from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('product','merchant') and enabled)<>2 then return;end if;
 return query with picked as (
 select w.scope_type,w.scope_id from wantiss_discovery_private.scope_work w
 where w.scope_type='goodiesMerchant' and w.dirty and w.next_attempt_at<=pg_catalog.clock_timestamp()
 and (w.lease_until is null or w.lease_until<=pg_catalog.clock_timestamp()) and w.attempts<2147483647
 order by w.next_attempt_at,w.scope_id limit p_limit for update of w skip locked
 ) update wantiss_discovery_private.scope_work w
 set claim_token=pg_catalog.gen_random_uuid(),lease_until=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_lease_seconds),attempts=w.attempts+1
 from picked p where (w.scope_type,w.scope_id)=(p.scope_type,p.scope_id) returning w.*;
end$$;

create function wantiss_discovery_private.retry_goodies_scope(p_business uuid,p_token uuid,p_claim uuid,p_error text,p_delay integer)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_business is null or p_token is null or p_claim is null or p_error is null or p_error not in ('SOURCE_ERROR','SCOPE_CHANGED','WORKER_ERROR') or p_delay is null or p_delay not between 1 and 300 then raise exception 'Invalid retry' using errcode='22023';end if;
 update wantiss_discovery_private.scope_work set claim_token=null,lease_until=null,next_attempt_at=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_delay),last_error_code=p_error
 where scope_type='goodiesMerchant' and scope_id=p_business::text and dirty and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp();
 return found;
end$$;

create function wantiss_discovery_private.expand_goodies_scope(p_business uuid,p_token uuid,p_claim uuid,p_limit integer)
returns table(processed integer,finished boolean) language plpgsql security invoker set search_path='' as $$
declare v_cursor text; v_id uuid; v_last text; v_count integer:=0; v_extra boolean:=false; v_adapters integer;
begin
 if p_business is null or p_token is null or p_claim is null or p_limit is null or p_limit not between 1 and 50 then raise exception 'Invalid scope expansion' using errcode='22023';end if;
 select count(*) into v_adapters from (select 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('product','merchant') and enabled order by kind for share) a;
 if v_adapters<>2 then return;end if;
 perform 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text and token=p_token for share;
 if not found then return;end if;
 select expansion_cursor into v_cursor from wantiss_discovery_private.scope_work where scope_type='goodiesMerchant' and scope_id=p_business::text and token=p_token and claim_token=p_claim and dirty and lease_until>pg_catalog.clock_timestamp() for update;
 if not found then return;end if;
 if v_cursor is null and (exists(select 1 from public.goodies_store_schedules where business_id=p_business and is_live) or exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='merchant' and source_id=p_business::text)) then
   perform wantiss_discovery_private.enqueue_goodies_publication('merchant',p_business);
 end if;
 -- UUID keyset with a bounded per-branch limit. Candidate source IDs for Goodies
 -- are canonical UUIDs by adapter contract; noncanonical values fail closed.
 for v_id in
   select q.id from (
     (select p.id from public.goodies_products p where p.business_id=p_business and (v_cursor is null or p.id>v_cursor::uuid) and ((p.review_status='approved' and p.is_available) or exists(select 1 from wantiss_discovery_private.ref_work w where w.feature='goodies' and w.kind='product' and w.source_id=p.id::text)) order by p.id limit p_limit+1)
     union
     (select c.source_id::uuid from wantiss_discovery_private.candidates c where c.feature='goodies' and c.kind='product' and c.merchant_source_id=p_business::text and (v_cursor is null or c.source_id>v_cursor collate "C") order by c.source_id::uuid limit p_limit+1)
   ) q order by q.id limit p_limit+1
 loop
   if v_count=p_limit then v_extra:=true;exit;end if;
   perform wantiss_discovery_private.enqueue_goodies_publication('product',v_id);
   v_last:=v_id::text;v_count:=v_count+1;
 end loop;
 -- Roll back this batch if lease expired during processing (including lock waits).
 if not exists(select 1 from wantiss_discovery_private.scope_work where scope_type='goodiesMerchant' and scope_id=p_business::text and token=p_token and claim_token=p_claim and lease_until>pg_catalog.clock_timestamp()) then
   raise exception 'Scope lease expired during expansion' using errcode='40001';
 end if;
 update wantiss_discovery_private.scope_work set expansion_cursor=case when v_extra then v_last else null end,
 dirty=v_extra,claim_token=null,lease_until=null,next_attempt_at=pg_catalog.clock_timestamp(),last_error_code=null,completed_at=case when v_extra then null else pg_catalog.clock_timestamp() end
 where scope_type='goodiesMerchant' and scope_id=p_business::text and token=p_token and claim_token=p_claim;
 return query select v_count,not v_extra;
end$$;

revoke all on all functions in schema wantiss_discovery_private from public,anon,authenticated,service_role;
do $$declare role_name text; r record;begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
   if pg_catalog.has_schema_privilege(role_name,'wantiss_discovery_private','USAGE') then raise exception 'Discovery schema exposed';end if;
   for r in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' loop
     if pg_catalog.has_function_privilege(role_name,r.oid,'EXECUTE') then raise exception 'Discovery function exposed';end if;
   end loop;
 end loop;
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Discovery must remain gated';end if;
end$$;
