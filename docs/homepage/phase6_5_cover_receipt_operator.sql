-- Trusted database operator only. No client or release operation.
-- After reading the cover evidence and measuring exact bytes, set LOCAL
-- wantiss.stayz_cover_listing and wantiss.stayz_cover_receipt in this
-- read committed transaction. The receipt includes size and MIME from the evidence.
do $record$
declare
  listing uuid := nullif(current_setting('wantiss.stayz_cover_listing',true),'')::uuid;
  receipt jsonb := nullif(current_setting('wantiss.stayz_cover_receipt',true),'')::jsonb;
  source record;
begin
  if auth.uid() is not null or current_setting('transaction_isolation') <> 'read committed'
    or row_security_active('storage.objects'::regclass)
    or row_security_active('public.stayz_listings'::regclass) then
    raise exception 'Authoritative database operator required' using errcode = '42501';
  end if;
  if listing is null or receipt is null or jsonb_typeof(receipt) <> 'object'
    or not (receipt ?& array['object_id','object_version','etag','width','height','sha256','size','mime'])
    or (select count(*) from jsonb_object_keys(receipt)) <> 8 then
    raise exception 'Missing exact trusted Stayz measurement receipt';
  end if;
  perform from public.stayz_listings where id = listing for share;
  select * into strict source from wantiss_discovery_private.stayz_cover_source(listing);
  perform from storage.objects o join storage.buckets b on b.id = o.bucket_id
    where o.id = source.id for share of o,b;
  select * into strict source from wantiss_discovery_private.stayz_cover_source(listing);
  if (source.id::text,source.version,source.etag,source.size,source.mime) is distinct from
    (receipt->>'object_id',receipt->>'object_version',receipt->>'etag',receipt->>'size',receipt->>'mime') then
    raise exception 'Cover object changed since measurement';
  end if;
  insert into wantiss_discovery_private.stayz_cover_measurements
    (object_id,object_version,etag,byte_size,mime,width,height,sha256)
  values (source.id,source.version,source.etag,source.size,source.mime,
    (receipt->>'width')::integer,(receipt->>'height')::integer,receipt->>'sha256')
  on conflict(object_id,object_version,etag) do nothing;
  if not exists (
    select from wantiss_discovery_private.stayz_cover_measurements m
    where (m.object_id,m.object_version,m.etag,m.byte_size,m.mime,m.width,m.height,m.sha256) =
      (source.id,source.version,source.etag,source.size,source.mime,
        (receipt->>'width')::integer,(receipt->>'height')::integer,receipt->>'sha256')
  ) then
    raise exception 'Conflicting measurement for the same object version';
  end if;
end
$record$;
