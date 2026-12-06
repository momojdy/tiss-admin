\set ON_ERROR_STOP on
begin;

-- The workflow injects the exact trusted operator script into this callable
-- anonymous block. The privileged role and storage rows are disposable.
create function pg_temp.record_stayz_cover() returns void language plpgsql as $fixture$
begin
  execute $receipt$
-- RUN COVER RECEIPT SCRIPT
  $receipt$;
end
$fixture$;

do $$
declare
  market constant uuid := '30000000-0000-4000-8000-000000000001';
  vendor constant uuid := '20000000-0000-4000-8000-000000000001';
  listing constant uuid := 'a0000000-0000-4000-8000-000000000099';
  object_id constant uuid := 'b0000000-0000-4000-8000-000000000099';
  title_only constant uuid := '70000000-0000-4000-8000-000000000655';
  media_policy constant uuid := '70000000-0000-4000-8000-000000000656';
  object_path text := vendor::text || '/' || listing::text || '/photos/cover.jpg';
  uri text := 'https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/listing-photos/' || object_path;
  receipt jsonb;
  result jsonb;
  revision text;
  role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(role_name,'wantiss_discovery_private.stayz_cover_measurements','SELECT,INSERT,UPDATE,DELETE')
      or has_function_privilege(role_name,'wantiss_discovery_private.stayz_cover_source(uuid)','EXECUTE') then
      raise exception 'Internal media evidence exposed';
    end if;
  end loop;
  if wantiss_discovery_private.stayz_nightly_base_rate('NaN','USD') is not null
    or wantiss_discovery_private.stayz_nightly_base_rate('Infinity','USD') is not null
    or wantiss_discovery_private.stayz_nightly_base_rate(12.345,'USD') is not null
    or wantiss_discovery_private.stayz_nightly_base_rate(10,'HTG') is not null
    or wantiss_discovery_private.stayz_nightly_base_rate(0,'USD') is not null then
    raise exception 'Invalid source rate was presented';
  end if;

  update public.businesses set verification = 'verified' where id = vendor;
  insert into public.stayz_listings(id,business_id,name,location,description,latitude,longitude,details,published,moderation_status,photos,overnight_price,currency)
  values (listing,vendor,'Coastal stay','fixture','Nightly discovery fixture',18,-72,jsonb_build_object('photoPaths',jsonb_build_array(object_path)),
    true,'published',jsonb_build_array(uri),115.30,'USD');
  insert into storage.objects(id,bucket_id,name,version,metadata)
  values (object_id,'listing-photos',object_path,'v1',jsonb_build_object('eTag',repeat('c',32),'size',1024,'mimetype','image/jpeg'));
  insert into wantiss_discovery_private.stayz_country_verifications(listing_id,market_id,country_code,verified_by)
  select listing,market,country_code,'80000000-0000-4000-8000-000000000002'::uuid
  from public.wantiss_shopping_markets where market_id=market;

  perform set_config('request.jwt.claims','{}',true);
  perform set_config('wantiss.stayz_cover_listing',listing::text,true);
  receipt := jsonb_build_object('object_id',object_id,'object_version','v1','etag',repeat('c',32),
    'size','1024','mime','image/jpeg','width',640,'height',480,'sha256',repeat('d',64));
  perform set_config('wantiss.stayz_cover_receipt',(receipt||'{"size":"2048"}')::text,true);
  begin
    perform pg_temp.record_stayz_cover();
    raise exception 'Stale receipt was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Cover object changed since measurement' then raise; end if;
  end;
  perform set_config('wantiss.stayz_cover_receipt',receipt::text,true);
  perform pg_temp.record_stayz_cover();
  perform pg_temp.record_stayz_cover();
  -- Source and verification were fabricated within one test transaction.
  update wantiss_discovery_private.stayz_cover_measurements set verified_at = now() where stayz_cover_measurements.object_id = (receipt->>'object_id')::uuid;

  insert into wantiss_discovery_private.feature_release_revisions
    (revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,approval_ref,evidence_ref,reason)
  values (title_only,'stayz',market,1,'released','normal',true,true,false,1,now(),'fixture','fixture','fixture'),
    (media_policy,'stayz',market,2,'released','normal',true,true,true,1,now(),'fixture','fixture','fixture');
  insert into wantiss_discovery_private.feature_release_current values ('stayz',market,title_only);
  update wantiss_discovery_private.source_adapters set enabled = true where feature = 'stayz';
  perform set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
  set local role authenticated;
  revision := public.wantiss_discovery_context_v1(market)->>'contextRevision';
  result := public.wantiss_stayz_discovery_v1(market,revision,'discover',null,null,null,null)->'entries'->0->'listing';
  if result->'price'->'amount'->>'minor' is distinct from '11530'
    or result->'price'->>'unit' is distinct from 'night'
    or result->'price'->>'indicative' is distinct from 'true'
    or jsonb_array_length(result->'media') is distinct from 0 then
    raise exception 'Base rate or media capability failed %',result;
  end if;
  reset role;

  update wantiss_discovery_private.feature_release_current set revision=media_policy where feature='stayz';
  set local role authenticated;
  revision := public.wantiss_discovery_context_v1(market)->>'contextRevision';
  result := public.wantiss_stayz_discovery_v1(market,revision,'search','coastal',null,null,null)->'entries'->0->'listing';
  if result->'media'->0->>'thumbnailUrl' is distinct from uri
    or result->'media'->0->>'width' is distinct from '640'
    or result->'price'->'amount'->>'minor' is distinct from '11530' then raise exception 'Verified cover missing in search %',result; end if;
  reset role;
  update storage.objects set version='v2' where id = (receipt->>'object_id')::uuid;
  set local role authenticated;
  result := public.wantiss_stayz_discovery_v1(market,revision,'discover',null,null,null,null)->'entries'->0->'listing';
  if jsonb_array_length(result->'media') is distinct from 0 or result->>'title' is distinct from 'Coastal stay' then
    raise exception 'Changed object leaked or affected the authorized listing';
  end if;
  reset role;
end
$$;

select 'PASS Stayz exact nightly base rate, measured cover, independent media gate, and changed object withdrawal';
rollback;
