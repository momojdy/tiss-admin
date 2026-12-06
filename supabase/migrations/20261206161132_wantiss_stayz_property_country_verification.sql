-- Stayz country verification. Leaves Stayz publication, booking and discovery release unchanged.
set local lock_timeout = '3s';

create table wantiss_discovery_private.stayz_country_verifications (
  listing_id uuid primary key references public.stayz_listings(id) on delete cascade,
  market_id uuid not null references public.wantiss_shopping_markets(market_id),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  verified_by uuid not null,
  verification_id uuid not null default gen_random_uuid()
);
alter table wantiss_discovery_private.stayz_country_verifications enable row level security;
revoke all on wantiss_discovery_private.stayz_country_verifications from public, anon, authenticated, service_role;

create function wantiss_discovery_private.stayz_location_snapshot(listing public.stayz_listings)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_array(listing.business_id, listing.location, listing.latitude, listing.longitude,
    listing.details->>'address', listing.details->>'city', listing.details->>'country',
    listing.details->>'countryCode', listing.details->>'country_code');
$$;
create function wantiss_discovery_private.stayz_location_version(listing public.stayz_listings)
returns text language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(extract(epoch from listing.updated_at),
    wantiss_discovery_private.stayz_location_snapshot(listing))::text,'UTF8')),'hex');
$$;
revoke all on function wantiss_discovery_private.stayz_location_snapshot(public.stayz_listings),
  wantiss_discovery_private.stayz_location_version(public.stayz_listings)
  from public, anon, authenticated, service_role;

-- A changed location or business starts a new review, including when the
-- merchant later returns the fields to their earlier values.
create function wantiss_discovery_private.invalidate_stayz_country_verification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if wantiss_discovery_private.stayz_location_snapshot(old)
    is distinct from wantiss_discovery_private.stayz_location_snapshot(new) then
    delete from wantiss_discovery_private.stayz_country_verifications where listing_id = new.id;
  end if;
  return new;
end
$$;
revoke all on function wantiss_discovery_private.invalidate_stayz_country_verification()
  from public, anon, authenticated, service_role;

create trigger invalidate_stayz_country_verification
after update on public.stayz_listings
for each row execute function wantiss_discovery_private.invalidate_stayz_country_verification();

-- Private source eligibility for undated results. Callers must also require
-- the applicable feature release and adapter gates before exposing a result.
create function wantiss_discovery_private.stayz_discovery_source_eligible(
  p_listing uuid, p_market uuid
) returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1
    from public.stayz_listings l
    join wantiss_discovery_private.stayz_country_verifications review on review.listing_id = l.id
    join public.wantiss_shopping_markets market using (market_id)
    where l.id = p_listing and market.market_id = p_market and market.is_listed
      and market.country_code = review.country_code
      and l.published and l.moderation_status = 'published'
      and public.stayz_listing_is_bookable(l.id)
  );
$$;
revoke all on function wantiss_discovery_private.stayz_discovery_source_eligible(uuid,uuid)
  from public, anon, authenticated, service_role;

create function private.wantiss_stayz_country_review_v1(p_after uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.wantiss_has_permission('ecosystem','view'), false) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'markets', (
      select coalesce(jsonb_agg(jsonb_build_object('id',market_id,'code',country_code,'name',display_name)
        order by display_name, market_id), '[]'::jsonb)
      from public.wantiss_shopping_markets where is_listed
    ),
    'properties', (
      select coalesce(jsonb_agg(to_jsonb(page) order by page.id), '[]'::jsonb)
      from (
        select l.id, l.name, l.location, l.latitude, l.longitude, l.published, l.moderation_status,
          wantiss_discovery_private.stayz_location_version(l) as location_version,
          review.market_id, review.verification_id, market.country_code,
          wantiss_discovery_private.stayz_discovery_source_eligible(l.id, review.market_id) as source_eligible
        from public.stayz_listings l
        left join wantiss_discovery_private.stayz_country_verifications review on review.listing_id = l.id
        left join public.wantiss_shopping_markets market
          on market.market_id = review.market_id and market.country_code = review.country_code and market.is_listed
        where p_after is null or l.id > p_after
        order by l.id limit 21
      ) page
    )
  );
end
$$;

create function private.wantiss_stayz_verify_country_v1(
  p_listing uuid, p_version text, p_previous uuid, p_market uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  listing public.stayz_listings%rowtype;
  previous uuid;
  verified_country text;
begin
  -- Use the same permissions as the existing Stayz publication decision.
  if auth.uid() is null
    or not coalesce(public.wantiss_has_permission('ecosystem','edit'), false)
    or not coalesce(public.wantiss_has_permission('content.publish','manage'), false) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  select * into strict listing from public.stayz_listings where id = p_listing for update;
  select verification_id into previous
    from wantiss_discovery_private.stayz_country_verifications where listing_id = listing.id;
  if wantiss_discovery_private.stayz_location_version(listing) is distinct from p_version or previous is distinct from p_previous then
    raise exception 'Property or country review changed. Reload and verify its current location.' using errcode = '40001';
  end if;

  if p_market is null then
    delete from wantiss_discovery_private.stayz_country_verifications where listing_id = listing.id;
    return;
  end if;
  select country_code into verified_country
    from public.wantiss_shopping_markets where market_id = p_market and is_listed for share;
  if verified_country is null or listing.latitude is null or listing.longitude is null
    or listing.latitude not between -90 and 90 or listing.longitude not between -180 and 180 then
    raise exception 'A mapped property location and a listed market are required.' using errcode = '22023';
  end if;

  insert into wantiss_discovery_private.stayz_country_verifications(listing_id, market_id, country_code, verified_by)
  values (listing.id, p_market, verified_country, auth.uid())
  on conflict (listing_id) do update set market_id = excluded.market_id, country_code = excluded.country_code,
    verified_by = excluded.verified_by, verification_id = excluded.verification_id;
end
$$;

create function public.wantiss_stayz_country_review_v1(p_after uuid)
returns jsonb language sql stable set search_path = '' as $$
  select private.wantiss_stayz_country_review_v1(p_after);
$$;

create function public.wantiss_stayz_verify_country_v1(
  p_listing uuid, p_version text, p_previous uuid, p_market uuid
) returns void language sql set search_path = '' as $$
  select private.wantiss_stayz_verify_country_v1(p_listing, p_version, p_previous, p_market);
$$;

revoke all on function private.wantiss_stayz_country_review_v1(uuid),
  private.wantiss_stayz_verify_country_v1(uuid,text,uuid,uuid),
  public.wantiss_stayz_country_review_v1(uuid),
  public.wantiss_stayz_verify_country_v1(uuid,text,uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.wantiss_stayz_country_review_v1(uuid),
  private.wantiss_stayz_verify_country_v1(uuid,text,uuid,uuid),
  public.wantiss_stayz_country_review_v1(uuid),
  public.wantiss_stayz_verify_country_v1(uuid,text,uuid,uuid) to authenticated;

create function private.wantiss_stayz_merchant_discovery_status_v1(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.is_business_member(p_business), false) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(properties) order by properties.updated_at desc, properties.id), '[]'::jsonb)
    from (
      select l.id, l.name as title, l.moderation_status as status, l.updated_at,
        market.country_code,
        wantiss_discovery_private.stayz_discovery_source_eligible(l.id, market.market_id) as source_eligible
      from public.stayz_listings l
      left join wantiss_discovery_private.stayz_country_verifications review on review.listing_id = l.id
      left join public.wantiss_shopping_markets market
        on market.market_id = review.market_id and market.country_code = review.country_code and market.is_listed
      where l.business_id = p_business
      order by l.updated_at desc, l.id limit 101
    ) properties
  );
end
$$;
create function public.wantiss_stayz_merchant_discovery_status_v1(p_business uuid)
returns jsonb language sql stable set search_path = '' as $$
  select private.wantiss_stayz_merchant_discovery_status_v1(p_business);
$$;
revoke all on function private.wantiss_stayz_merchant_discovery_status_v1(uuid),
  public.wantiss_stayz_merchant_discovery_status_v1(uuid) from public, anon, authenticated, service_role;
grant execute on function private.wantiss_stayz_merchant_discovery_status_v1(uuid),
  public.wantiss_stayz_merchant_discovery_status_v1(uuid) to authenticated;
