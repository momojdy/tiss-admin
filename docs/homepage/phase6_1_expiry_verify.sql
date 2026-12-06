-- Run in a read-only transaction as an authorized database operator.
-- Set wantiss.internal_pilot_deadline to the reviewed pilot cutoff first.
-- This check observes closure. It does not close, reactivate or clean up the pilot.
do $verify$
declare
  expected_deadline timestamptz := nullif(current_setting('wantiss.internal_pilot_deadline', true), '')::timestamptz;
  pilot_market uuid;
  pilot_business uuid;
begin
  if expected_deadline is null or clock_timestamp() < expected_deadline then
    raise exception 'The reviewed pilot deadline is required and must have passed';
  end if;

  select market.market_id, source.business_id into strict pilot_market, pilot_business
    from wantiss_discovery_private.feature_release_current current_release
    join wantiss_discovery_private.feature_release_revisions release using (feature, market_id, revision)
    join wantiss_discovery_private.goodies_preview_sources source using (revision)
    join public.wantiss_shopping_markets market using (market_id)
    where current_release.feature = 'goodies' and market.country_code = 'PH'
      and release.lifecycle = 'internal_preview' and release.allow_discover and not release.allow_search
      and release.effective_until = expected_deadline;

  if (select count(*) from wantiss_discovery_private.feature_release_current) <> 1 then
    raise exception 'A successor or additional release requires separate verification';
  end if;
  if exists (select from cron.job where jobname = 'wantiss-goodies-6-1-ph-restricted-acceptance') then
    raise exception 'The expired pilot job is still registered';
  end if;
  if exists (select from wantiss_discovery_private.source_adapters where feature = 'goodies' and enabled) then
    raise exception 'Goodies discovery adapters remain enabled after the pilot deadline';
  end if;
  if wantiss_discovery_private.goodies_preview_worker_ready(pilot_market, pilot_business) is not null then
    raise exception 'The expired worker still accepts the pilot scope';
  end if;
  if exists (
    select from public.wantiss_shopping_markets market
    cross join (values ('discover'), ('search'), ('viewMedia')) capability(name)
    cross join lateral wantiss_discovery_private.discovery_release_decision('goodies', market.market_id, capability.name) decision
    where market.is_listed and decision.allowed
  ) then
    raise exception 'Goodies public capability admitted after pilot expiry';
  end if;
end;
$verify$;

select 'PASS 6.1 expiry: pilot job absent, adapters disabled, worker closed and public capabilities denied';
