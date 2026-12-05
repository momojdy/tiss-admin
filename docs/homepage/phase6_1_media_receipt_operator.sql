-- Privileged operator transaction only; NOT a migration or client API.
-- Before executing: independently measure genuine original object bytes with
-- phase6_1_measure_media.py, then SET LOCAL wantiss.internal_media_receipt to
-- the measured receipt plus authoritative size and MIME. The receipt itself
-- is not a signature; never trust client-supplied dimensions.
-- Rechecks exact live source/storage association and refuses metadata drift.
-- No media capability, release pointer, enrollment or source is changed.
do $record$
declare r jsonb;v_id uuid;v_width integer;v_height integer;v_size bigint;v_version text;v_etag text;v_mime text;v_actual uuid;
begin
 if auth.uid() is not null or current_setting('transaction_isolation')<>'read committed'
 or row_security_active('storage.objects'::regclass) or row_security_active('public.goodies_products'::regclass)
 then raise exception 'Authoritative operator required' using errcode='42501';end if;
 r:=nullif(current_setting('wantiss.internal_media_receipt',true),'')::jsonb;
 if r is null or jsonb_typeof(r)<>'object' then raise exception 'Missing trusted measurement receipt';end if;
 if not (r ?& array['object_id','object_version','etag','width','height','sha256','size','mime'])
 or (select count(*) from jsonb_object_keys(r))<>8
 or coalesce(r->>'object_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 or coalesce(r->>'object_version','') !~ '^[A-Za-z0-9_-]{1,128}$'
 or coalesce(r->>'etag','') !~ '^("[a-fA-F0-9]{32}"|[a-fA-F0-9]{32})$'
 or coalesce(r->>'sha256','') !~ '^[a-f0-9]{64}$'
 or coalesce(r->>'width','') !~ '^[1-9][0-9]{0,5}$'
 or coalesce(r->>'height','') !~ '^[1-9][0-9]{0,5}$'
 or coalesce(r->>'size','') !~ '^[1-9][0-9]{0,7}$'
 or coalesce(r->>'mime','') not in ('image/jpeg','image/png','image/webp')
 then raise exception 'Invalid trusted measurement receipt';end if;
 v_id:=(r->>'object_id')::uuid;v_version:=r->>'object_version';v_etag:=r->>'etag';v_mime:=r->>'mime';
 v_width:=(r->>'width')::integer;v_height:=(r->>'height')::integer;v_size:=(r->>'size')::bigint;
 if v_width>100000 or v_height>100000 or v_width::bigint*v_height>40000000 or v_size>10485760 then raise exception 'Measurement exceeds safety bounds';end if;
 if exists(select 1 from public.wantiss_shopping_markets m cross join (values ('discover'),('search'),('viewMedia')) cap(name) cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,cap.name) d where m.is_listed and d.allowed) then raise exception 'Public release not closed';end if;
 select o.id into strict v_actual
 from public.wantiss_shopping_markets m
 cross join lateral wantiss_discovery_private.goodies_preview_policy(m.market_id) q
 join wantiss_discovery_private.goodies_preview_sources s on s.revision=q.revision
 join storage.objects o on o.id=v_id
 join storage.buckets b on b.id=o.bucket_id and b.public
 where m.country_code='PH' and m.is_listed
 and wantiss_discovery_private.goodies_preview_worker_ready(m.market_id,s.business_id)=q.revision
 and (select count(*) from wantiss_discovery_private.goodies_preview_sources p where p.revision=q.revision)=1
 and o.bucket_id='listing-photos' and o.version=v_version
 and o.metadata->>'eTag'=v_etag and o.metadata->>'size'=v_size::text and o.metadata->>'mimetype'=v_mime
 and o.name like s.business_id::text||'/goodies/%'
 and o.name ~ '^[A-Za-z0-9_./-]+$' and o.name !~ '(^|/)\.\.?(/|$)'
 and (exists(select 1 from public.goodies_products p where p.business_id=s.business_id and coalesce(nullif(p.photo_urls->>0,''),p.photo_url)='https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/'||o.bucket_id||'/'||o.name)
 or exists(select 1 from public.goodies_store_schedules st where st.business_id=s.business_id and coalesce(nullif(st.thumbnail_url,''),nullif(st.cover_url,''),st.logo_url)='https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/'||o.bucket_id||'/'||o.name))
 for share of o,b;
 insert into wantiss_discovery_private.goodies_media_dimensions(object_id,object_version,etag,width,height,verified_at)
 values(v_actual,v_version,v_etag,v_width,v_height,clock_timestamp())
 on conflict(object_id,object_version,etag) do nothing;
 if not exists(select 1 from wantiss_discovery_private.goodies_media_dimensions d where (d.object_id,d.object_version,d.etag)=(v_actual,v_version,v_etag) and d.width=v_width and d.height=v_height) then raise exception 'Conflicting measurement for identical object version';end if;
end$record$;
