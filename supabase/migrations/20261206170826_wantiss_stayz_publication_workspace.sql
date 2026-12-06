-- Workspace transport for the existing Stayz merchant and staff publication rules.
set local lock_timeout = '3s';

create table wantiss_discovery_private.stayz_draft_requests (
  business_id uuid not null references public.businesses(id) on delete cascade,
  request_id uuid not null,
  listing_id uuid not null unique references public.stayz_listings(id) on delete cascade,
  primary key (business_id, request_id)
);
alter table wantiss_discovery_private.stayz_draft_requests enable row level security;
revoke all on wantiss_discovery_private.stayz_draft_requests from public, anon, authenticated, service_role;

create function wantiss_discovery_private.stayz_require_property_manager(p_business uuid)
returns void language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select from public.business_members where business_id = p_business and user_id = auth.uid()
      and role in ('owner','admin')
  ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
end
$$;
revoke all on function wantiss_discovery_private.stayz_require_property_manager(uuid)
  from public, anon, authenticated, service_role;

create function private.wantiss_stayz_vendor_workspace_v1(p_business uuid, p_listing uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  version_at timestamptz;
begin
  perform wantiss_discovery_private.stayz_require_property_manager(p_business);
  select updated_at into version_at from public.stayz_listings
  where id = p_listing and business_id = p_business;
  if not found then raise exception 'Property unavailable' using errcode = 'P0002'; end if;
  return public.stayz_merchant_property(p_listing) || jsonb_build_object('version',version_at);
end
$$;

create function private.wantiss_stayz_vendor_save_v1(
  p_business uuid, p_listing uuid, p_request uuid, p_version timestamptz, p_fields jsonb, p_submit boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  listing public.stayz_listings%rowtype;
  saved_id uuid;
begin
  perform wantiss_discovery_private.stayz_require_property_manager(p_business);
  if p_submit is null then raise exception 'Missing property save action' using errcode = '22023'; end if;
  if p_listing is null then
    if p_request is null or p_version is not null or p_submit then
      raise exception 'Save the property draft first' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(p_business::text || '/' || p_request::text, 65170826));
    select listing_id into saved_id from wantiss_discovery_private.stayz_draft_requests
    where business_id = p_business and request_id = p_request;
    if not found then
      saved_id := public.stayz_save_property(null,p_business,p_fields,false);
      insert into wantiss_discovery_private.stayz_draft_requests values (p_business,p_request,saved_id);
    end if;
  else
    select * into listing from public.stayz_listings where id = p_listing and business_id = p_business for update;
    if not found then raise exception 'Property unavailable' using errcode = 'P0002'; end if;
    if listing.updated_at is distinct from p_version or listing.published
      or listing.moderation_status not in ('draft','paused','rejected') then
      raise exception 'Property changed or is no longer editable. Reopen it first.' using errcode = '40001';
    end if;
    saved_id := public.stayz_save_property(p_listing,p_business,p_fields,p_submit);
  end if;
  select * into strict listing from public.stayz_listings where id = saved_id and business_id = p_business;
  return jsonb_build_object('id',listing.id,'version',listing.updated_at,'status',listing.moderation_status);
end
$$;

create function private.wantiss_stayz_review_decision_v1(p_listing uuid, p_version text, p_publish boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  listing public.stayz_listings%rowtype;
begin
  if auth.uid() is null
    or not coalesce(public.wantiss_has_permission('ecosystem','edit'),false)
    or not coalesce(public.wantiss_has_permission('content.publish','manage'),false) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into strict listing from public.stayz_listings where id = p_listing for update;
  if p_publish is null or wantiss_discovery_private.stayz_location_version(listing) is distinct from p_version
    or (listing.moderation_status <> 'in_review' and (p_publish or not listing.published)) then
    raise exception 'Property changed or is no longer awaiting this decision. Reload it first.' using errcode = '40001';
  end if;
  perform public.stayz_admin_property_decision(listing.id,p_publish);
end
$$;

create or replace function private.wantiss_stayz_country_review_v1(p_after uuid)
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
          l.description, l.photos, l.currency, l.overnight_price,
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

create function public.wantiss_stayz_vendor_workspace_v1(p_business uuid, p_listing uuid)
returns jsonb language sql stable set search_path = '' as $$
  select private.wantiss_stayz_vendor_workspace_v1(p_business,p_listing);
$$;
revoke all on function public.wantiss_stayz_vendor_workspace_v1(uuid,uuid),
  private.wantiss_stayz_vendor_workspace_v1(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.wantiss_stayz_vendor_workspace_v1(uuid,uuid),
  private.wantiss_stayz_vendor_workspace_v1(uuid,uuid) to authenticated;

create function public.wantiss_stayz_vendor_save_v1(p_business uuid, p_listing uuid, p_request uuid, p_version timestamptz, p_fields jsonb, p_submit boolean)
returns jsonb language sql set search_path = '' as $$
  select private.wantiss_stayz_vendor_save_v1(p_business,p_listing,p_request,p_version,p_fields,p_submit);
$$;
revoke all on function public.wantiss_stayz_vendor_save_v1(uuid,uuid,uuid,timestamptz,jsonb,boolean),
  private.wantiss_stayz_vendor_save_v1(uuid,uuid,uuid,timestamptz,jsonb,boolean) from public, anon, authenticated, service_role;
grant execute on function public.wantiss_stayz_vendor_save_v1(uuid,uuid,uuid,timestamptz,jsonb,boolean),
  private.wantiss_stayz_vendor_save_v1(uuid,uuid,uuid,timestamptz,jsonb,boolean) to authenticated;

create function public.wantiss_stayz_review_decision_v1(p_listing uuid, p_version text, p_publish boolean)
returns void language sql set search_path = '' as $$
  select private.wantiss_stayz_review_decision_v1(p_listing,p_version,p_publish);
$$;
revoke all on function public.wantiss_stayz_review_decision_v1(uuid,text,boolean),
  private.wantiss_stayz_review_decision_v1(uuid,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.wantiss_stayz_review_decision_v1(uuid,text,boolean),
  private.wantiss_stayz_review_decision_v1(uuid,text,boolean) to authenticated;
