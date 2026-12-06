-- Phase 6 closed-baseline check for an authorized database operator.
-- Use this after the Goodies pilot expires. It also accepts the inactive Stayz adapter.
-- A changed baseline requires reviewing the source or release, then updating this checkpoint.
begin isolation level repeatable read read only;

do $verify$
declare
  expected_features constant text[] := array[
    'goodies','globiz','prezo','bidz','stayz','habita','rideza','flyz','glowz','services',
    'gatherz','artsLits','konsoliss','sourcingPlus','lutz','dealz','streamz','frenzies','woulib','topup'
  ];
  checked integer;
  denied integer;
begin
  if (select array_agg(country_code order by country_code)
      from public.wantiss_shopping_markets where is_listed)
      is distinct from array['CA','DO','HT','PH','US']::text[] then
    raise exception 'Phase 6 listed market baseline changed';
  end if;

  if (select count(*) from wantiss_discovery_private.source_adapters
      where feature = 'goodies' and kind in ('merchant','product')) <> 2
      or exists (select 1 from wantiss_discovery_private.source_adapters
        where not ((feature = 'goodies' and kind in ('merchant','product'))
          or (feature = 'stayz' and kind = 'property'))
          or adapter_version <> 1 or enabled)
      or exists (select 1 from wantiss_discovery_private.candidates where feature <> 'goodies') then
    raise exception 'Phase 6 adapter or deferred-feature candidate baseline changed';
  end if;

  if exists (
    select 1 from wantiss_discovery_private.feature_release_current
    join wantiss_discovery_private.feature_release_revisions using (feature, market_id, revision)
    join public.wantiss_shopping_markets using (market_id)
    where feature <> 'goodies' or country_code <> 'PH'
      or lifecycle <> 'internal_preview'
      or effective_until is null or effective_until > now()
  ) then
    raise exception 'Unexpected release pointer outside the expired PH Goodies pilot';
  end if;

  select count(*), count(*) filter (where decision.allowed is false
      and decision.reason in ('RELEASE_NOT_APPROVED', 'PREVIEW_ONLY', 'RELEASE_NOT_EFFECTIVE'))
    into checked, denied
    from unnest(expected_features) as feature(id)
    cross join public.wantiss_shopping_markets as market
    cross join (values ('discover'), ('search'), ('viewMedia')) as capability(name)
    left join lateral wantiss_discovery_private.discovery_release_decision(
      feature.id, market.market_id, capability.name
    ) as decision on true
    where market.is_listed;

  if checked <> 300 or denied <> 300 then
    raise exception 'Expected 300 closed public capabilities, observed % closed out of %', denied, checked;
  end if;
end
$verify$;

-- Source counts are observational. Candidate rows still require admission policy.
select 'PASS 20 features × 5 listed markets × 3 public capabilities denied' as result,
  (select count(*) from public.stayz_listings) as stayz_listings,
  (select count(*) from public.stayz_listings where published) as stayz_published,
  (select count(*) from public.konsoliss_booking_routes) as konsoliss_routes,
  (select count(*) from public.konsoliss_booking_routes
    where requests_enabled and service_verified) as konsoliss_verified_request_routes,
  (select count(*) from public.frenzies_tournaments where status = 'open') as frenzies_open,
  (select count(*) from public.products) as generic_products,
  (select count(*) from wantiss_discovery_private.candidates where feature = 'goodies')
    as retained_goodies_candidates;

rollback;
