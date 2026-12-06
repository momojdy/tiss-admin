\set ON_ERROR_STOP on
begin;
create function pg_temp.stayz_request(market uuid, surface text, query text default null,
  after_id uuid default null, listing uuid default null, source_revision text default null)
returns jsonb language sql as $$
  select public.wantiss_stayz_discovery_v1(market, repeat('a',64), surface, query, after_id, listing, source_revision)
  where public.wantiss_discovery_context_v1(market)->>'contextRevision' is null
  union all
  select public.wantiss_stayz_discovery_v1(market, context->>'contextRevision', surface, query, after_id, listing, source_revision)
  from (select public.wantiss_discovery_context_v1(market) context) c
  where context->>'contextRevision' is not null
$$;

do $$
declare
  ht constant uuid := '30000000-0000-4000-8000-000000000001';
  elsewhere constant uuid := '30000000-0000-4000-8000-000000000002';
  vendor constant uuid := '20000000-0000-4000-8000-000000000001';
  listing constant uuid := 'a0000000-0000-4000-8000-000000000001';
  draft constant uuid := 'a0000000-0000-4000-8000-000000000002';
  missing_country constant uuid := 'a0000000-0000-4000-8000-000000000003';
  policy constant uuid := '70000000-0000-4000-8000-000000000651';
  other_policy constant uuid := '70000000-0000-4000-8000-000000000652';
  revision text;
  result jsonb;
  role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(role_name,'public.wantiss_stayz_discovery_v1(uuid,text,text,text,uuid,uuid,text)','EXECUTE')
      is distinct from (role_name = 'authenticated') then raise exception 'Unexpected buyer gateway grant'; end if;
  end loop;

  set local role authenticated;
  perform set_config('request.jwt.claims','{}',true);
  if pg_temp.stayz_request(ht,'discover')->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'No-session request admitted'; end if;
  perform set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
  if pg_temp.stayz_request(ht,'discover')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'Unapproved release admitted'; end if;
  reset role;

  update public.businesses set verification = 'verified' where id = vendor;
  insert into public.stayz_listings(id,business_id,name,description,location,latitude,longitude,details,published,moderation_status) values
    (listing,vendor,'Garden House','Crème courtyard','Test address',18,-72,'{}',true,'published'),
    (draft,vendor,'Draft house','fixture','Test address',18,-72,'{}',false,'paused'),
    (missing_country,vendor,'Unverified house','fixture','Test address',18,-72,'{"country":"Haiti"}',true,'published');
  insert into wantiss_discovery_private.stayz_country_verifications(listing_id,market_id,country_code,verified_by)
  select property, ht, country_code, '80000000-0000-4000-8000-000000000002'::uuid
  from public.wantiss_shopping_markets cross join unnest(array[listing,draft]) property where market_id = ht;
  insert into wantiss_discovery_private.feature_release_revisions
    (revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,contract_version,effective_from,approval_ref,evidence_ref,reason)
  values (policy,'stayz',ht,1,'released','normal',true,true,1,now(),'fixture','fixture','fixture'),
    (other_policy,'stayz',elsewhere,1,'released','normal',true,false,1,now(),'fixture','fixture','fixture');
  insert into wantiss_discovery_private.feature_release_current values ('stayz',ht,policy),('stayz',elsewhere,other_policy);

  set local role authenticated;
  if pg_temp.stayz_request(ht,'discover')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'Disabled adapter admitted'; end if;
  reset role;
  update wantiss_discovery_private.source_adapters set enabled=true where feature='stayz' and kind='property';
  set local role authenticated;

  result := pg_temp.stayz_request(ht,'discover');
  revision := result->'entries'->0->'listing'->>'sourceRevision';
  if jsonb_array_length(result->'entries') is distinct from 1
    or result->'entries'->0->'listing'->>'availability' is distinct from 'scheduleRequired'
    or result->'entries'->0->'listing'->>'title' is distinct from 'Garden House'
    or (result->'entries'->0->'listing') ?| array['description','address','latitude','longitude','price']
    or revision is null then raise exception 'Undated Home projection violated source or privacy %',result; end if;
  if jsonb_array_length(pg_temp.stayz_request(elsewhere,'discover')->'entries') is distinct from 0
    or pg_temp.stayz_request(elsewhere,'search','garden')->>'code' is distinct from 'UNAVAILABLE'
    or public.wantiss_stayz_discovery_v1(elsewhere,result->>'contextRevision','discover',null,null,null,null)->>'code'
      is distinct from 'CONTEXT_CHANGED' then raise exception 'Cross-market or cross-capability access'; end if;

  if jsonb_array_length(pg_temp.stayz_request(ht,'search','GARDEN crème')->'entries') is distinct from 1
    or jsonb_array_length(pg_temp.stayz_request(ht,'search','Garden absent')->'entries') is distinct from 0
    or pg_temp.stayz_request(ht,'search','   ')->>'code' is distinct from 'INVALID_REQUEST'
    or pg_temp.stayz_request(ht,'search',repeat('x',97))->>'code' is distinct from 'INVALID_REQUEST' then
    raise exception 'Text match or query bound failed';
  end if;
  if pg_temp.stayz_request(ht,'search',null,null,listing,revision)->'entries'->0->'listing'->'ref'->>'sourceId' is distinct from listing::text
    or pg_temp.stayz_request(ht,'discover',null,null,draft,revision)->>'code' is distinct from 'UNAVAILABLE' then
    raise exception 'Exact handoff failed';
  end if;
  reset role;

  insert into public.stayz_listings(id,business_id,name,location,published,moderation_status)
  select ('a0000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid,vendor,'Garden stay '||n,'fixture',true,'published'
  from generate_series(1,21) n;
  insert into wantiss_discovery_private.stayz_country_verifications(listing_id,market_id,country_code,verified_by)
  select l.id,ht,m.country_code,'80000000-0000-4000-8000-000000000002'::uuid
  from public.stayz_listings l cross join public.wantiss_shopping_markets m
  where l.name like 'Garden stay %' and m.market_id = ht;
  set local role authenticated;
  result := pg_temp.stayz_request(ht,'discover');
  if jsonb_array_length(result->'entries') is distinct from 20 or result->>'next' is null
    or jsonb_array_length(pg_temp.stayz_request(ht,'discover',null,(result->>'next')::uuid)->'entries') is distinct from 2 then
    raise exception 'Pagination skipped or duplicated eligible properties';
  end if;
  reset role;
  update public.stayz_listings set location = 'Moved' where id = listing;
  set local role authenticated;
  if pg_temp.stayz_request(ht,'discover',null,null,listing,revision)->>'code' is distinct from 'UNAVAILABLE' then
    raise exception 'Original property handoff survived a move';
  end if;
  reset role;
end
$$;
select 'PASS Stayz undated Home, text search, exact property handoff, market guard and paging';
rollback;
