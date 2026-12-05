-- 6.1: Goodies source metadata, measured media, original-route revalidation,
-- read-only staff visibility. No source mutation, approval, worker enable or scheduling.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.feature_release_current)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception 'Expected gated discovery baseline';end if;
end$$;

-- Dimensions must be independently measured from exact stored bytes by a
-- trusted operator/worker. User-supplied dimensions and inferred ratios
-- are not accepted. Object version and ETag bind verification to bytes;
-- this private relation has no client grant, upload or publication API.
create table wantiss_discovery_private.goodies_media_dimensions (
 object_id uuid not null,
 object_version text not null,
 etag text not null,
 width integer not null check(width between 1 and 100000),
 height integer not null check(height between 1 and 100000),
 verified_at timestamptz not null default clock_timestamp(),
 primary key(object_id,object_version,etag)
);
alter table wantiss_discovery_private.goodies_media_dimensions enable row level security;
revoke all on wantiss_discovery_private.goodies_media_dimensions from public,anon,authenticated,service_role;

-- Original source URL must match the current public object in the exact
-- business-owned Goodies namespace. No arbitrary URL, private bucket,
-- signed URL, external redirect or unverified dimensions. Return one image
-- only for this initial card. A missing/changed object is omitted, not faked.
create function wantiss_discovery_private.goodies_verified_media(p_kind text,p_id uuid,p_business uuid,p_market uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_url text;v_media jsonb;
begin
 if not exists(select 1 from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'viewMedia') where allowed) then return '[]'::jsonb;end if;
 if p_kind='product' then
  select coalesce(nullif(p.photo_urls->>0,''),p.photo_url) into v_url from public.goodies_products p where p.id=p_id and p.business_id=p_business;
 elsif p_kind='merchant' and p_id=p_business then
  select coalesce(nullif(s.thumbnail_url,''),nullif(s.cover_url,''),s.logo_url) into v_url from public.goodies_store_schedules s where s.business_id=p_business;
 else return '[]'::jsonb;end if;
 if v_url is null or char_length(v_url)>2048 then return '[]'::jsonb;end if;
 select pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id',o.id::text,'type','image','width',d.width,'height',d.height,'thumbnailUrl',v_url,'version',o.version,'access','public'))
 into v_media from storage.objects o join storage.buckets b on b.id=o.bucket_id and b.public
 join wantiss_discovery_private.goodies_media_dimensions d on (d.object_id,d.object_version,d.etag)=(o.id,o.version,o.metadata->>'eTag')
 where o.bucket_id='listing-photos'
 and o.name like p_business::text||'/goodies/%'
 and o.name ~ '^[A-Za-z0-9_./-]+$' and o.name !~ '(^|/)\.\.?(/|$)'
 and v_url='https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/'||o.bucket_id||'/'||o.name
 and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp')
 and d.verified_at<=pg_catalog.now();
 return coalesce(v_media,'[]'::jsonb);
end$$;
create or replace function wantiss_discovery_private.goodies_feed_entry(p_kind text,p_id uuid,p_market uuid,p_until timestamptz)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare c record;p record;v_av record;v_merch record;v_release record;v_price jsonb;v_ref jsonb;v_until timestamptz;v_entry jsonb;v_store record;v_category jsonb;v_media jsonb;
begin
 if not wantiss_discovery_private.goodies_candidate_for_surface(p_kind,p_id,p_market,'discover') then return null;end if;
 select * into c from wantiss_discovery_private.candidates where feature='goodies' and kind=p_kind and source_id=p_id::text;
 select * into p from wantiss_discovery_private.goodies_projection(p_kind,p_id);
 if not found or p.title is distinct from c.search_title or p.source_updated_at is distinct from c.source_updated_at then return null;end if;
 -- Conservative initial public standard-product slice. Existing OTC is not
 -- declared illegal; omitted pending feature-specific customer admission.
 if p_kind='product' then
  if not exists(select 1 from public.goodies_products x where x.id=p_id and x.restriction='none') then return null;end if;
  v_price:=wantiss_discovery_private.goodies_base_price(p_kind,p_id);
  if v_price is null then return null;end if;
 elsif not exists(select 1 from public.goodies_products x where x.business_id=p_id and x.restriction='none'
  and wantiss_discovery_private.goodies_stock_eligible(x.review_status,x.is_available,x.stock,x.restriction,x.name,x.description)
  and wantiss_discovery_private.goodies_usd_minor(x.price) is not null) then return null;
 end if;
 select * into strict v_av from wantiss_discovery_private.goodies_availability_at(p_kind,p_id,pg_catalog.now());
 select * into strict v_merch from wantiss_discovery_private.goodies_merchant_eligibility(p.business_id);
 select * into strict v_release from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'discover');
 if not v_av.eligible or not v_merch.eligible or not v_release.allowed then return null;end if;
 v_until:=least(p_until,coalesce(v_merch.next_recheck_at,'infinity'::timestamptz),coalesce(v_release.policy_expires_at,'infinity'::timestamptz));
 select wantiss_discovery_private.goodies_schedule_deadline(s.hours,s.scheduled_order_timezone,pg_catalog.now(),v_until) into v_until from public.goodies_store_schedules s where s.business_id=p.business_id;
 if v_until is null or v_until<=pg_catalog.now() then return null;end if;
 select s.store_id,pg_catalog.btrim(coalesce(nullif(pg_catalog.btrim(s.store_name),''),b.name)) display_name,s.category into v_store from public.goodies_store_schedules s join public.businesses b on b.id=s.business_id where s.business_id=p.business_id and s.is_live;
 if not found or v_store.store_id is null or char_length(v_store.store_id) not between 1 and 256 or v_store.store_id ~ '[[:cntrl:]]' or v_store.store_id<>pg_catalog.btrim(v_store.store_id) or char_length(v_store.display_name) not between 1 and 256 or v_store.display_name ~ '[[:cntrl:]]' then return null;end if;
 v_category:=case when v_store.category in ('restaurants','produce','beverages','bakery','meat','groceries','haitian','care','drugstore') then pg_catalog.jsonb_build_array('goodies:'||v_store.category) else '[]'::jsonb end;
 v_media:=wantiss_discovery_private.goodies_verified_media(p_kind,p_id,p.business_id,p_market);
 v_ref:=pg_catalog.jsonb_build_object('feature','goodies','kind',p_kind,'sourceId',p_id::text);
 v_entry:=pg_catalog.jsonb_build_object('ref',v_ref,'sourceRevision',c.source_revision,'title',p.title,'categoryIds',v_category,'merchant',pg_catalog.jsonb_build_object('publicId',v_store.store_id,'displayName',v_store.display_name),'media',v_media,'availability',v_av.availability,'marketIds',pg_catalog.jsonb_build_array(p_market::text),'sourceUpdatedAt',wantiss_discovery_private.feed_utc(p.source_updated_at),'observedAt',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(v_until),'target',pg_catalog.jsonb_build_object('type','listing','ref',v_ref));
 if v_price is not null then v_entry:=v_entry||pg_catalog.jsonb_build_object('price',v_price);end if;
 return pg_catalog.jsonb_build_object('type','listing','entryId',pg_catalog.format('["goodies","%s","%s"]',p_kind,p_id::text),'listing',v_entry);
end$$;

-- Current route resolution: source ID and revision, never client-supplied
-- store route. Resolve after account/context and fresh entry checks. No cart
-- or reservation. Original Goodies catalogue/checkout remains authoritative.
create function private.wantiss_goodies_discovery_route_v1(p_market uuid,p_context text,p_kind text,p_id uuid,p_source_revision text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c record;e jsonb;v_store text;
begin
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code);end if;
 if p_context is distinct from c.context_revision then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED');end if;
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or coalesce(p_source_revision,'') !~ '^[0-9a-f]{64}$' then return wantiss_discovery_private.feed_error('INVALID_REQUEST');end if;
 e:=wantiss_discovery_private.goodies_feed_entry(p_kind,p_id,p_market,c.valid_until);
 if e is null or e->'listing'->>'sourceRevision' is distinct from p_source_revision then return wantiss_discovery_private.feed_error('UNAVAILABLE');end if;
 v_store:=e->'listing'->'merchant'->>'publicId';
 return pg_catalog.jsonb_build_object('v',1,'kind',p_kind,'sourceId',p_id::text,'storeId',v_store,'sourceRevision',p_source_revision,'contextRevision',c.context_revision);
end$$;
create function public.wantiss_goodies_discovery_route_v1(p_market uuid,p_context text,p_kind text,p_id uuid,p_source_revision text)
returns jsonb language sql stable security invoker set search_path='' as $$select private.wantiss_goodies_discovery_route_v1(p_market,p_context,p_kind,p_id,p_source_revision)$$;

-- Staff visibility only; no release publisher or customer impersonation.
-- Same current Goodies operations permission as its actual dashboard,
-- plus current authenticated nonanonymous live session. Aggregate only.
create function private.wantiss_goodies_discovery_admin_v1()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_user uuid;v_session uuid;v_markets jsonb;
begin
 begin v_user:=auth.uid();v_session:=(auth.jwt()->>'session_id')::uuid;exception when invalid_text_representation then raise exception 'Sign in required' using errcode='28000';end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' or not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=v_session and s.user_id=v_user and (s.not_after is null or s.not_after>pg_catalog.now()) and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=pg_catalog.now())) then raise exception 'Sign in required' using errcode='28000';end if;
 if not private.goodies_has_staff_permission('goodies.ops','view') then raise exception 'Goodies administrator access required' using errcode='42501';end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('countryCode',m.country_code,'marketId',m.market_id,'allowed',d.allowed,'reason',d.reason) order by m.country_code),'[]'::jsonb)
 into v_markets from public.wantiss_shopping_markets m cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,'discover') d where m.is_listed;
 return pg_catalog.jsonb_build_object('v',1,'enabledAdapters',(select count(*) from wantiss_discovery_private.source_adapters where feature='goodies' and enabled),'queuedRefs',(select count(*) from wantiss_discovery_private.ref_work where feature='goodies' and dirty),'candidates',(select count(*) from wantiss_discovery_private.candidates where feature='goodies'),'verifiedMedia',(select count(*) from wantiss_discovery_private.goodies_media_dimensions d join storage.objects o on (d.object_id,d.object_version,d.etag)=(o.id,o.version,o.metadata->>'eTag')),'markets',v_markets);
end$$;
create function public.wantiss_goodies_discovery_admin_v1()
returns jsonb language sql stable security invoker set search_path='' as $$select private.wantiss_goodies_discovery_admin_v1()$$;
revoke all on function private.wantiss_goodies_discovery_route_v1(uuid,text,text,uuid,text),public.wantiss_goodies_discovery_route_v1(uuid,text,text,uuid,text),private.wantiss_goodies_discovery_admin_v1(),public.wantiss_goodies_discovery_admin_v1() from public,anon,authenticated,service_role;
grant execute on function private.wantiss_goodies_discovery_route_v1(uuid,text,text,uuid,text),public.wantiss_goodies_discovery_route_v1(uuid,text,text,uuid,text),private.wantiss_goodies_discovery_admin_v1(),public.wantiss_goodies_discovery_admin_v1() to authenticated;
revoke all on all functions in schema wantiss_discovery_private from public,anon,authenticated,service_role;
