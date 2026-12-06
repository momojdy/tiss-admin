\set ON_ERROR_STOP on
begin;

do $$
declare
  property constant uuid := '20000000-0000-4000-8000-000000000001';
  unlocated constant uuid := '20000000-0000-4000-8000-000000000002';
  business constant uuid := '10000000-0000-4000-8000-000000000001';
  other_business constant uuid := '10000000-0000-4000-8000-000000000002';
  ht constant uuid := '30000000-0000-4000-8000-000000000001';
  do_market constant uuid := '30000000-0000-4000-8000-000000000002';
  unlisted constant uuid := '30000000-0000-4000-8000-000000000003';
  result jsonb;
  version text;
  prior uuid;
  role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(role_name,'wantiss_discovery_private.stayz_country_verifications','select,insert,update,delete')
      or has_function_privilege(role_name,'wantiss_discovery_private.stayz_discovery_source_eligible(uuid,uuid)','execute') then
      raise exception 'Private verification leaked to %', role_name;
    end if;
  end loop;
  if has_function_privilege('anon','public.wantiss_stayz_country_review_v1(uuid)','execute')
    or has_function_privilege('service_role','public.wantiss_stayz_verify_country_v1(uuid,text,uuid,uuid)','execute') then
    raise exception 'Unexpected public RPC grant';
  end if;
  if wantiss_discovery_private.stayz_discovery_source_eligible(property,ht) then
    raise exception 'Published property without verified country was admitted';
  end if;
  set local role authenticated;
  begin
    perform public.wantiss_stayz_country_review_v1(null);
    raise exception 'Missing session admitted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('fixture.user','00000000-0000-4000-8000-000000000002', true);
  result := public.wantiss_stayz_country_review_v1(null);
  if jsonb_array_length(result->'markets') <> 2 then raise exception 'Unlisted markets returned'; end if;
  version := result->'properties'->0->>'location_version';
  begin
    perform public.wantiss_stayz_verify_country_v1(property,version,null,ht);
    raise exception 'Read-only staff wrote a verification';
  exception when insufficient_privilege then null;
  end;

  perform set_config('fixture.user','00000000-0000-4000-8000-000000000001', true);
  begin
    perform public.wantiss_stayz_verify_country_v1(property,version,null,unlisted);
    raise exception 'Unlisted market verified';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.wantiss_stayz_verify_country_v1(unlocated,result->'properties'->1->>'location_version',null,ht);
    raise exception 'Unlocated property verified';
  exception when invalid_parameter_value then null;
  end;
  perform public.wantiss_stayz_verify_country_v1(property,version,null,ht);
  begin
    perform public.wantiss_stayz_verify_country_v1(property,version,null,do_market);
    raise exception 'Stale second verifier succeeded';
  exception when serialization_failure then null;
  end;
  result := public.wantiss_stayz_country_review_v1(null);
  prior := (result->'properties'->0->>'verification_id')::uuid;
  if result->'properties'->0->>'country_code' is distinct from 'HT' or prior is null then
    raise exception 'Admin could not reopen the saved verification';
  end if;
  if jsonb_array_length(public.wantiss_stayz_country_review_v1(property)->'properties') <> 1 then
    raise exception 'Review list cursor failed';
  end if;

  perform set_config('fixture.user','00000000-0000-4000-8000-000000000003', true);
  result := public.wantiss_stayz_merchant_discovery_status_v1(business);
  if jsonb_array_length(result) <> 1 or result->0->>'country_code' is distinct from 'HT'
    or result->0->>'source_eligible' is distinct from 'true' or result->0 ? 'verification_id' then
    raise exception 'Merchant source status inconsistent or overexposed';
  end if;
  begin
    perform public.wantiss_stayz_merchant_discovery_status_v1(other_business);
    raise exception 'Merchant could read another business';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.wantiss_stayz_verify_country_v1(property,version,prior,do_market);
    raise exception 'Merchant could reassign market';
  exception when insufficient_privilege then null;
  end;

  reset role;
  if not wantiss_discovery_private.stayz_discovery_source_eligible(property,ht)
    or wantiss_discovery_private.stayz_discovery_source_eligible(property,do_market) then
    raise exception 'Market mismatch admitted';
  end if;
  update public.stayz_listings set published = false, moderation_status = 'paused' where id = property;
  if wantiss_discovery_private.stayz_discovery_source_eligible(property,ht) then raise exception 'Paused source admitted'; end if;
  update public.stayz_listings set published = true, moderation_status = 'published' where id = property;
  update public.businesses set verification = 'restricted' where id = business;
  if wantiss_discovery_private.stayz_discovery_source_eligible(property,ht) then raise exception 'Restricted merchant admitted'; end if;
  update public.businesses set verification = 'verified' where id = business;
  update public.wantiss_shopping_markets set is_listed = false where market_id = ht;
  if wantiss_discovery_private.stayz_discovery_source_eligible(property,ht) then raise exception 'Delisted market admitted'; end if;
  update public.wantiss_shopping_markets set is_listed = true where market_id = ht;
  if not wantiss_discovery_private.stayz_discovery_source_eligible(property,ht) then raise exception 'Restored listing rejected'; end if;
  update public.wantiss_shopping_markets set country_code = 'US' where market_id = ht;
  if wantiss_discovery_private.stayz_discovery_source_eligible(property,ht) then raise exception 'Reassigned market admitted'; end if;
  update public.wantiss_shopping_markets set country_code = 'HT' where market_id = ht;

  set local role authenticated;
  update public.stayz_listings set location = 'Moved' where id = property;
  reset role;
  if wantiss_discovery_private.stayz_discovery_source_eligible(property,ht)
    or exists (select from wantiss_discovery_private.stayz_country_verifications where listing_id = property) then
    raise exception 'Move retained country verification';
  end if;

  set local role authenticated;
  perform set_config('fixture.user','00000000-0000-4000-8000-000000000001', true);
  begin
    perform public.wantiss_stayz_verify_country_v1(property,version,null,ht);
    raise exception 'Old location snapshot admitted with the same updated_at';
  exception when serialization_failure then null;
  end;
  result := public.wantiss_stayz_country_review_v1(null);
  version := result->'properties'->0->>'location_version';
  perform public.wantiss_stayz_verify_country_v1(property,version,null,ht);
  result := public.wantiss_stayz_country_review_v1(null);
  prior := (result->'properties'->0->>'verification_id')::uuid;
  perform public.wantiss_stayz_verify_country_v1(property,version,prior,null);
  reset role;
  if wantiss_discovery_private.stayz_discovery_source_eligible(property,ht) then
    raise exception 'Cleared verification still admitted';
  end if;
end
$$;

select 'PASS Stayz country lifecycle, admin and merchant permissions, source visibility and market withdrawal';
rollback;
