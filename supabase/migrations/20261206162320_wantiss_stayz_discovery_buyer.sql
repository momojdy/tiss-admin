-- Stayz Home and text search. A separate approval is required for each capability.
set local lock_timeout = '3s';

insert into wantiss_discovery_private.source_adapters(feature, kind, adapter_version)
values ('stayz', 'property', 1);

create index stayz_country_market_listing
  on wantiss_discovery_private.stayz_country_verifications(market_id, listing_id);

create function private.wantiss_stayz_discovery_v1(
  p_market uuid, p_context text, p_surface text, p_query text, p_after uuid,
  p_listing uuid, p_source_revision text
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  context record;
  policy record;
  terms text[];
  until_at timestamptz;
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
    select l.id, trim(l.name) as title, l.updated_at,
      encode(sha256(convert_to(jsonb_build_array(l.id, extract(epoch from l.updated_at),
        l.name, l.description, h.verification_id, policy.policy_revision)::text, 'UTF8')), 'hex') as revision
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
      'listing', jsonb_build_object(
        'ref', jsonb_build_object('feature','stayz','kind','property','sourceId',id),
        'sourceRevision',revision,'title',title,'categoryIds',jsonb_build_array(),
        'availability','scheduleRequired','media',jsonb_build_array(),
        'marketIds',jsonb_build_array(p_market),
        'sourceUpdatedAt',wantiss_discovery_private.feed_utc(updated_at),
        'observedAt',wantiss_discovery_private.feed_utc(now()),
        'validUntil',wantiss_discovery_private.feed_utc(until_at),
        'target',jsonb_build_object('type','listing','ref',
          jsonb_build_object('feature','stayz','kind','property','sourceId',id))
      )) order by id) from page),'[]'::jsonb)
  ) into rows;
  if p_listing is not null and jsonb_array_length(rows->'entries') <> 1 then
    return wantiss_discovery_private.feed_error('UNAVAILABLE');
  end if;
  return rows || jsonb_build_object('v',1,'contextRevision',context.context_revision,
    'serverTime',wantiss_discovery_private.feed_utc(now()),'validUntil',wantiss_discovery_private.feed_utc(until_at));
end
$$;

create function public.wantiss_stayz_discovery_v1(
  p_market uuid, p_context text, p_surface text, p_query text, p_after uuid,
  p_listing uuid, p_source_revision text
) returns jsonb language sql stable set search_path = '' as $$
  select private.wantiss_stayz_discovery_v1(p_market,p_context,p_surface,p_query,p_after,p_listing,p_source_revision);
$$;
revoke all on function public.wantiss_stayz_discovery_v1(uuid,text,text,text,uuid,uuid,text),
  private.wantiss_stayz_discovery_v1(uuid,text,text,text,uuid,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.wantiss_stayz_discovery_v1(uuid,text,text,text,uuid,uuid,text),
  private.wantiss_stayz_discovery_v1(uuid,text,text,text,uuid,uuid,text) to authenticated;
