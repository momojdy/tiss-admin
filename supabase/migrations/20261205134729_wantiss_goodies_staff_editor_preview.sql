-- Shared source assembly with separate consumer and staff authorization.
-- No policy, enrollment, source, media measurement or scheduler changes.
set local lock_timeout='3s';
set local statement_timeout='30s';

create function wantiss_discovery_private.goodies_measured_media(p_kind text,p_id uuid,p_business uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_url text;v_media jsonb;
begin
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

create function wantiss_discovery_private.goodies_authorized_entry(p_kind text,p_id uuid,p_market uuid,p_until timestamptz,p_policy uuid,p_media boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare c record;p record;v_av record;v_merch record;v_price jsonb;v_ref jsonb;v_until timestamptz;v_entry jsonb;v_store record;v_category jsonb;v_media jsonb;
begin
 if p_policy is null or p_until is null or p_kind not in ('product','merchant')
 or not coalesce(p_market=wantiss_discovery_private.goodies_ref_market(p_kind,p_id),false)
 or not wantiss_discovery_private.goodies_candidate_is_current(p_kind,p_id)
 then return null;end if;
 select * into c from wantiss_discovery_private.candidates where feature='goodies' and kind=p_kind and source_id=p_id::text;
 if not found or c.release_revision is distinct from p_policy
 or not wantiss_discovery_private.goodies_preview_source_allowed(p_market,c.merchant_source_id::uuid,p_policy) then return null;end if;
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
 if not v_av.eligible or not v_merch.eligible then return null;end if;
 v_until:=least(p_until,pg_catalog.now()+interval '5 seconds',coalesce(v_merch.next_recheck_at,'infinity'::timestamptz));
 select wantiss_discovery_private.goodies_schedule_deadline(s.hours,s.scheduled_order_timezone,pg_catalog.now(),v_until) into v_until from public.goodies_store_schedules s where s.business_id=p.business_id;
 if v_until is null or v_until<=pg_catalog.now() then return null;end if;
 select s.store_id,pg_catalog.btrim(coalesce(nullif(pg_catalog.btrim(s.store_name),''),b.name)) display_name,s.category into v_store from public.goodies_store_schedules s join public.businesses b on b.id=s.business_id where s.business_id=p.business_id and s.is_live;
 if not found or v_store.store_id is null or char_length(v_store.store_id) not between 1 and 256 or v_store.store_id ~ '[[:cntrl:]]' or v_store.store_id<>pg_catalog.btrim(v_store.store_id) or char_length(v_store.display_name) not between 1 and 256 or v_store.display_name ~ '[[:cntrl:]]' then return null;end if;
 v_category:=case when v_store.category in ('restaurants','produce','beverages','bakery','meat','groceries','haitian','care','drugstore') then pg_catalog.jsonb_build_array('goodies:'||v_store.category) else '[]'::jsonb end;
 v_media:=case when p_media then wantiss_discovery_private.goodies_measured_media(p_kind,p_id,p.business_id) else '[]'::jsonb end;
 v_ref:=pg_catalog.jsonb_build_object('feature','goodies','kind',p_kind,'sourceId',p_id::text);
 v_entry:=pg_catalog.jsonb_build_object('ref',v_ref,'sourceRevision',c.source_revision,'title',p.title,'categoryIds',v_category,'merchant',pg_catalog.jsonb_build_object('publicId',v_store.store_id,'displayName',v_store.display_name),'media',v_media,'availability',v_av.availability,'marketIds',pg_catalog.jsonb_build_array(p_market::text),'sourceUpdatedAt',wantiss_discovery_private.feed_utc(p.source_updated_at),'observedAt',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(v_until),'target',pg_catalog.jsonb_build_object('type','listing','ref',v_ref));
 if v_price is not null then v_entry:=v_entry||pg_catalog.jsonb_build_object('price',v_price);end if;
 return pg_catalog.jsonb_build_object('type','listing','entryId',pg_catalog.format('["goodies","%s","%s"]',p_kind,p_id::text),'listing',v_entry);
end$$;

-- The consumer wrapper retains its original current audience/surface checks.
-- No caller-supplied policy or media flag is accepted by a client gateway.
create or replace function wantiss_discovery_private.goodies_feed_entry(p_kind text,p_id uuid,p_market uuid,p_until timestamptz)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare d record;v_media boolean;
begin
 if not wantiss_discovery_private.goodies_candidate_for_surface(p_kind,p_id,p_market,'discover') then return null;end if;
 select * into strict d from wantiss_discovery_private.discovery_consumer_decision('goodies',p_market,'discover');
 if not d.allowed then return null;end if;
 select coalesce(bool_or(x.allowed and x.policy_revision=d.policy_revision),false) into v_media
 from wantiss_discovery_private.discovery_consumer_decision('goodies',p_market,'viewMedia') x;
 return wantiss_discovery_private.goodies_authorized_entry(p_kind,p_id,p_market,least(p_until,coalesce(d.policy_expires_at,'infinity'::timestamptz)),d.policy_revision,v_media);
end$$;

-- Staff can preview only the current approved internal scope. This is a
-- read-only projection, not buyer impersonation or release/publish authority.
create function private.wantiss_goodies_discovery_editor_v1(p_market uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q record;r record;e jsonb;v_entries jsonb:='[]'::jsonb;v_until timestamptz;v_context text;v_count integer:=0;
begin
 perform private.wantiss_goodies_discovery_admin_v1();
 if p_market is null then return wantiss_discovery_private.feed_error('MARKET_UNAVAILABLE');end if;
 select * into q from wantiss_discovery_private.goodies_preview_policy(p_market);
 if not found or not exists(select 1 from wantiss_discovery_private.source_adapters where feature='goodies' and enabled)
 then return wantiss_discovery_private.feed_error('UNAVAILABLE');end if;
 select least(pg_catalog.now()+interval '5 seconds',q.expires_at,coalesce(s.not_after,'infinity'::timestamptz)) into strict v_until from auth.sessions s where s.id=(auth.jwt()->>'session_id')::uuid and s.user_id=auth.uid();
 v_context:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('staff-editor',auth.uid(),auth.jwt()->>'session_id',p_market,q.revision)::text,'UTF8')),'hex');
 for r in select c.kind,c.source_id from wantiss_discovery_private.candidates c
 join wantiss_discovery_private.candidate_markets m using(feature,kind,source_id)
 join wantiss_discovery_private.goodies_preview_sources s on s.revision=q.revision and s.business_id::text=c.merchant_source_id
 where c.feature='goodies' and c.release_revision=q.revision and m.market_id=p_market
 order by c.kind,c.source_id limit 21
 loop
  v_count:=v_count+1;
  if v_count>20 then return wantiss_discovery_private.feed_error('UNAVAILABLE');end if;
  e:=wantiss_discovery_private.goodies_authorized_entry(r.kind,r.source_id::uuid,p_market,v_until,q.revision,q.allow_media);
  if e is not null then
   v_entries:=v_entries||pg_catalog.jsonb_build_array(e);
   v_until:=least(v_until,(e->'listing'->>'validUntil')::timestamptz);
  end if;
 end loop;
 if v_until<=pg_catalog.clock_timestamp() then return wantiss_discovery_private.feed_error('TEMPORARY_FAILURE',true);end if;
 return pg_catalog.jsonb_build_object('v',1,'channel','forYou','requestId',pg_catalog.gen_random_uuid()::text,'contextRevision',v_context,'generation',q.revision::text,
 'serverTime',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(v_until),'entries',v_entries,'nextCursor',null,'hasMore',false,'coverage','partial');
end$$;
create function public.wantiss_goodies_discovery_editor_v1(p_market uuid)
returns jsonb language sql stable security invoker set search_path='' as $$select private.wantiss_goodies_discovery_editor_v1(p_market)$$;
revoke all on function wantiss_discovery_private.goodies_measured_media(text,uuid,uuid),wantiss_discovery_private.goodies_authorized_entry(text,uuid,uuid,timestamptz,uuid,boolean),private.wantiss_goodies_discovery_editor_v1(uuid),public.wantiss_goodies_discovery_editor_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function private.wantiss_goodies_discovery_editor_v1(uuid),public.wantiss_goodies_discovery_editor_v1(uuid) to authenticated;
