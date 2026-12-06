\set ON_ERROR_STOP on
begin;

do $$
declare
  market constant uuid := '30000000-0000-4000-8000-000000000001';
  vendor constant uuid := '20000000-0000-4000-8000-000000000001';
  other_vendor constant uuid := '20000000-0000-4000-8000-000000000002';
  buyer constant uuid := '80000000-0000-4000-8000-000000000001';
  operator constant uuid := '80000000-0000-4000-8000-000000000003';
  owner constant uuid := '80000000-0000-4000-8000-000000000009';
  request_id constant uuid := '90000000-0000-4000-8000-000000000006';
  policy constant uuid := '70000000-0000-4000-8000-000000000653';
  claims jsonb := '{"role":"authenticated","iss":"https://fixture.supabase.co/auth/v1"}';
  fields jsonb := '{"title":"Review lifecycle house","ptype":"House","address":"Sample road","city":"Sample town","country":"Haiti","lat":"18","lng":"-72","timezone":"America/Port-au-Prince","price":"120","guests":"2","photos":[]}';
  item jsonb;
  source uuid;
  version_at timestamptz;
  reviewed_version text;
  revision text;
  result jsonb;
  photos jsonb;
  evidence jsonb;
begin
  fields := fields || jsonb_build_object('desc', repeat('A property description for the controlled test. ', 2));
  update public.businesses set verification = 'verified' where id = vendor;
  insert into public.business_members(business_id,user_id,role) values (vendor,owner,'owner');
  set local role authenticated;
  perform set_config('request.jwt.claims',(claims || jsonb_build_object('sub',buyer))::text,true);
  begin
    perform public.wantiss_stayz_vendor_save_v1(vendor,null,request_id,null,fields,false);
    raise exception 'Buyer created a vendor draft';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims',(claims || jsonb_build_object('sub',owner))::text,true);
  item := public.wantiss_stayz_vendor_save_v1(vendor,null,request_id,null,fields,false);
  source := (item->>'id')::uuid;
  version_at := (item->>'version')::timestamptz;
  if item->>'status' is distinct from 'draft'
    or public.wantiss_stayz_vendor_save_v1(vendor,null,request_id,null,fields,false)->>'id' is distinct from source::text
    or public.wantiss_stayz_vendor_workspace_v1(vendor,source)->'fields'->>'title' is distinct from fields->>'title' then
    raise exception 'Draft creation, retry or reopen failed';
  end if;
  begin
    perform public.wantiss_stayz_vendor_workspace_v1(other_vendor,source);
    raise exception 'Cross-business draft read admitted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.wantiss_stayz_vendor_save_v1(vendor,source,request_id,version_at - interval '1 second',fields,false);
    raise exception 'Stale vendor draft write admitted';
  exception when serialization_failure then null;
  end;
  begin
    perform public.wantiss_stayz_vendor_save_v1(vendor,source,request_id,version_at,fields,true);
    raise exception 'Property submitted with no photos';
  exception when raise_exception then
    if sqlerrm <> 'Complete the property details' then raise; end if;
  end;
  reset role;

  select jsonb_agg(vendor::text || '/' || source::text || '/photos/fixture-' || n || '.jpg' order by n)
  into photos from generate_series(1,5) n;
  insert into storage.objects(id,bucket_id,name)
  select gen_random_uuid(),'listing-photos',path from jsonb_array_elements_text(photos) path;
  fields := fields || jsonb_build_object('photos',photos);
  set local role authenticated;
  item := public.wantiss_stayz_vendor_save_v1(vendor,source,request_id,version_at,fields,true);
  if item->>'status' is distinct from 'in_review' then raise exception 'Vendor submission did not reach review'; end if;
  begin
    perform public.wantiss_stayz_vendor_save_v1(vendor,source,request_id,(item->>'version')::timestamptz,fields,false);
    raise exception 'An owner edited a locked submission';
  exception when serialization_failure then null;
  end;
  reset role;
  if wantiss_discovery_private.stayz_discovery_source_eligible(source,market) then
    raise exception 'Pending property became eligible';
  end if;

  set local role authenticated;
  begin
    perform public.wantiss_stayz_review_decision_v1(source,repeat('a',64),true);
    raise exception 'Seller could self-approve';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',(claims || jsonb_build_object('sub',operator))::text,true);
  select property into strict evidence from jsonb_array_elements(public.wantiss_stayz_country_review_v1(null)->'properties') property
  where property->>'id' = source::text;
  reviewed_version := evidence->>'location_version';
  if evidence->>'description' is distinct from fields->>'desc'
    or jsonb_array_length(evidence->'photos') is distinct from 5 then
    raise exception 'Actual Admin review did not include saved property evidence';
  end if;
  begin
    perform public.wantiss_stayz_review_decision_v1(source,repeat('a',64),true);
    raise exception 'Stale Admin review admitted';
  exception when serialization_failure then null;
  end;
  perform public.wantiss_stayz_review_decision_v1(source,reviewed_version,true);
  reset role;
  if not exists(select from public.stayz_notices where business_id = vendor and title = 'Property approved')
    or wantiss_discovery_private.stayz_discovery_source_eligible(source,market) then
    raise exception 'Source approval did not notify the merchant or skipped country verification';
  end if;

  set local role authenticated;
  select property->>'location_version' into strict reviewed_version
  from jsonb_array_elements(public.wantiss_stayz_country_review_v1(null)->'properties') property
  where property->>'id' = source::text;
  perform public.wantiss_stayz_verify_country_v1(source,reviewed_version,null,market);
  reset role;
  if not wantiss_discovery_private.stayz_discovery_source_eligible(source,market) then
    raise exception 'Published, verified property did not qualify';
  end if;
  insert into wantiss_discovery_private.feature_release_revisions
    (revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,contract_version,effective_from,approval_ref,evidence_ref,reason)
  values (policy,'stayz',market,1,'released','normal',true,1,now(),'fixture','fixture','fixture');
  insert into wantiss_discovery_private.feature_release_current values ('stayz',market,policy);
  update wantiss_discovery_private.source_adapters set enabled = true where feature = 'stayz';
  set local role authenticated;
  perform set_config('request.jwt.claims',(claims || jsonb_build_object('sub',buyer,'session_id','81000000-0000-4000-8000-000000000001'))::text,true);
  revision := public.wantiss_discovery_context_v1(market)->>'contextRevision';
  result := public.wantiss_stayz_discovery_v1(market,revision,'discover',null,null,null,null);
  if result->'entries'->0->'listing'->'ref'->>'sourceId' is distinct from source::text then
    raise exception 'Buyer could not see the vendor-submitted and staff-approved property';
  end if;
  perform set_config('request.jwt.claims',(claims || jsonb_build_object('sub',operator))::text,true);
  perform public.wantiss_stayz_review_decision_v1(source,reviewed_version,false);
  perform set_config('request.jwt.claims',(claims || jsonb_build_object('sub',buyer,'session_id','81000000-0000-4000-8000-000000000001'))::text,true);
  if jsonb_array_length(public.wantiss_stayz_discovery_v1(market,revision,'discover',null,null,null,null)->'entries')
    is distinct from 0 or public.wantiss_stayz_discovery_v1(market,revision,'discover',null,null,source,
      result->'entries'->0->'listing'->>'sourceRevision')->>'code' is distinct from 'UNAVAILABLE' then
    raise exception 'Staff withdrawal left a buyer card or deep link active';
  end if;
  reset role;
end
$$;
select 'PASS Stayz draft retry, vendor submission, Admin approval and withdrawal, and buyer visibility';
rollback;
