-- Stayz source-backed base rates and measured covers. No release or storage changes.
set local lock_timeout = '3s';

create table wantiss_discovery_private.stayz_cover_measurements (
  object_id uuid not null,
  object_version text not null check (object_version ~ '^[A-Za-z0-9_-]{1,128}$'),
  etag text not null check (etag ~ '^("[a-fA-F0-9]{32}"|[a-fA-F0-9]{32})$'),
  byte_size text not null check (byte_size ~ '^[1-9][0-9]{0,7}$' and byte_size::bigint <= 10485760),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  width integer not null check (width between 1 and 100000),
  height integer not null check (height between 1 and 100000),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  verified_at timestamptz not null default clock_timestamp(),
  primary key (object_id, object_version, etag),
  check (width::bigint * height <= 40000000)
);
alter table wantiss_discovery_private.stayz_cover_measurements enable row level security;
revoke all on wantiss_discovery_private.stayz_cover_measurements from public, anon, authenticated, service_role;

create function wantiss_discovery_private.stayz_cover_source(p_listing uuid)
returns table(id uuid, version text, etag text, size text, mime text, url text)
language sql stable set search_path = '' as $$
  select o.id, o.version, o.metadata->>'eTag', o.metadata->>'size', o.metadata->>'mimetype', l.photos->>0
  from public.stayz_listings l
  join storage.objects o on o.bucket_id = 'listing-photos' and o.name = l.details->'photoPaths'->>0
  join storage.buckets b on b.id = o.bucket_id and b.public
  where l.id = p_listing
    and o.name ~ ('^' || l.business_id::text || '/' || l.id::text || '/photos/[A-Za-z0-9_.-]+[.](jpg|jpeg|png|webp)$')
    and length(o.name) <= 500
    and l.photos->>0 = 'https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/listing-photos/' || o.name
    and o.version ~ '^[A-Za-z0-9_-]{1,128}$'
    and o.metadata->>'eTag' ~ '^("[a-fA-F0-9]{32}"|[a-fA-F0-9]{32})$'
    and case when o.metadata->>'size' ~ '^[1-9][0-9]{0,7}$' then (o.metadata->>'size')::bigint <= 10485760 else false end
    and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp');
$$;

create function wantiss_discovery_private.stayz_verified_cover(p_listing uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((
    select jsonb_build_array(jsonb_build_object('id',s.id,'type','image','width',m.width,'height',m.height,
      'thumbnailUrl',s.url,'version',s.version,'access','public'))
    from wantiss_discovery_private.stayz_cover_source(p_listing) s
    join wantiss_discovery_private.stayz_cover_measurements m
      on (m.object_id,m.object_version,m.etag,m.byte_size,m.mime)=(s.id,s.version,s.etag,s.size,s.mime)
    where m.verified_at <= now()
  ), '[]'::jsonb);
$$;

create function wantiss_discovery_private.stayz_nightly_base_rate(p_amount numeric,p_currency text)
returns jsonb language sql stable set search_path = '' as $$
  -- Stayz currently stores USD base rates. Unsupported currency or fractional
  -- cents are omitted. No date quote, rate conversion, discounts, taxes or fees.
  select case when p_currency = 'USD' and p_amount > 0 and p_amount < 1e28::numeric
    and p_amount = trunc(p_amount,2) then
      jsonb_build_object('kind','exact','amount',jsonb_build_object('currency',p_currency,
        'minor',trunc(p_amount*100)::text,'exponent',2),'unit','night','indicative',true,
        'observedAt',wantiss_discovery_private.feed_utc(now()))
  end;
$$;
revoke all on function wantiss_discovery_private.stayz_cover_source(uuid),
  wantiss_discovery_private.stayz_verified_cover(uuid),
  wantiss_discovery_private.stayz_nightly_base_rate(numeric,text) from public, anon, authenticated, service_role;

create or replace function private.wantiss_stayz_discovery_v1(
  p_market uuid, p_context text, p_surface text, p_query text, p_after uuid,
  p_listing uuid, p_source_revision text
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  context record;
  policy record;
  terms text[];
  until_at timestamptz;
  show_media boolean;
  rows jsonb;
begin
  if p_surface is null or p_surface not in ('discover', 'search')
    or p_context is null or p_context !~ '^[0-9a-f]{64}$'
    or (p_listing is null) <> (p_source_revision is null)
    or (p_listing is not null and (p_after is not null or p_query is not null))
    or (p_surface = 'discover' and p_query is not null)
    or (p_surface = 'search' and p_listing is null and p_query is null)
    or (p_source_revision is not null and p_source_revision !~ '^[0-9a-f]{64}$')
    or (p_query is not null and (length(p_query) not between 1 and 96 or p_query ~ '[[:cntrl:]]')) then
    return wantiss_discovery_private.feed_error('INVALID_REQUEST');
  end if;
  if p_query is not null then
    select array_agg(distinct word) into terms
    from regexp_split_to_table(wantiss_discovery_private.search_normalize(p_query), '[[:space:]]+') word
    where word <> '';
    if terms is null or cardinality(terms) > 8 then
      return wantiss_discovery_private.feed_error('INVALID_REQUEST');
    end if;
  end if;

  select * into strict context from wantiss_discovery_private.feed_context(p_market);
  if context.error_code is not null then
    return wantiss_discovery_private.feed_error(context.error_code);
  end if;
  if context.context_revision <> p_context then
    return wantiss_discovery_private.feed_error('CONTEXT_CHANGED');
  end if;
  select * into strict policy
  from wantiss_discovery_private.discovery_release_decision('stayz', p_market, p_surface);
  if not policy.allowed or not exists (
    select from wantiss_discovery_private.source_adapters
    where feature = 'stayz' and kind = 'property' and enabled and adapter_version = 1
  ) then
    return wantiss_discovery_private.feed_error('UNAVAILABLE');
  end if;
  until_at := least(context.valid_until, coalesce(policy.policy_expires_at, 'infinity'::timestamptz));
  if until_at <= now() then return wantiss_discovery_private.feed_error('UNAVAILABLE'); end if;
  select exists (
    select from wantiss_discovery_private.discovery_release_decision('stayz',p_market,'viewMedia') media
    where media.allowed and media.policy_revision = policy.policy_revision
  ) into show_media;

  -- Bound work before filtering. Carry the final inspected ID even through a
  -- page of withdrawn or non-matching rows so the next page remains reachable.
  with hints as materialized (
    select review.listing_id, review.verification_id
    from wantiss_discovery_private.stayz_country_verifications review
    where review.market_id = p_market
      and (p_listing is null or review.listing_id = p_listing)
      and (p_after is null or review.listing_id > p_after)
    order by review.listing_id
    limit 101
  ), eligible as materialized (
    select l.id, trim(l.name) as title, l.updated_at, l.overnight_price, l.currency,
      encode(sha256(convert_to(jsonb_build_array(l.id, extract(epoch from l.updated_at),
        l.name, l.description, l.overnight_price, l.currency, l.photos->>0, h.verification_id, policy.policy_revision)::text, 'UTF8')), 'hex') as revision
    from (select * from hints order by listing_id limit 100) h
    join public.stayz_listings l on l.id = h.listing_id
    where wantiss_discovery_private.stayz_discovery_source_eligible(l.id, p_market)
      and char_length(trim(l.name)) between 1 and 512 and l.name !~ '[[:cntrl:]]'
      and l.updated_at <= now()
      and not exists (
        select from unnest(terms) word
        where strpos(wantiss_discovery_private.search_normalize(
          left(coalesce(l.name,'') || ' ' || coalesce(l.description,''), 4608)), word) = 0
      )
    order by l.id limit 21
  ), page as materialized (
    select * from eligible e
    where p_source_revision is null or e.revision = p_source_revision
    order by e.id limit 20
  )
  select jsonb_build_object(
    'next', case when (select count(*) from eligible) > 20 then (select max(id::text) from page)
      when (select count(*) from hints) > 100
      then (select listing_id::text from hints order by listing_id offset 99 limit 1)
      end,
    'entries', coalesce((select jsonb_agg(jsonb_build_object(
      'type', 'listing', 'entryId', '["stayz","property","' || id::text || '"]',
      'listing', jsonb_strip_nulls(jsonb_build_object(
        'ref', jsonb_build_object('feature','stayz','kind','property','sourceId',id),
        'sourceRevision',revision,'title',title,'categoryIds',jsonb_build_array(),
        'availability','scheduleRequired',
        'media',case when show_media then wantiss_discovery_private.stayz_verified_cover(id) else '[]'::jsonb end,
        'price',wantiss_discovery_private.stayz_nightly_base_rate(overnight_price,currency),
        'marketIds',jsonb_build_array(p_market),
        'sourceUpdatedAt',wantiss_discovery_private.feed_utc(updated_at),
        'observedAt',wantiss_discovery_private.feed_utc(now()),
        'validUntil',wantiss_discovery_private.feed_utc(until_at),
        'target',jsonb_build_object('type','listing','ref',
          jsonb_build_object('feature','stayz','kind','property','sourceId',id))
      ))) order by id) from page),'[]'::jsonb)
  ) into rows;
  if p_listing is not null and jsonb_array_length(rows->'entries') <> 1 then
    return wantiss_discovery_private.feed_error('UNAVAILABLE');
  end if;
  return rows || jsonb_build_object('v',1,'contextRevision',context.context_revision,
    'serverTime',wantiss_discovery_private.feed_utc(now()),'validUntil',wantiss_discovery_private.feed_utc(until_at));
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
          jsonb_array_length(wantiss_discovery_private.stayz_verified_cover(l.id)) = 1 as cover_measured,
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
