-- Phase 4.24: founder-approved unified compatibility navigation baseline, not a release or commerce grant.
-- Versioned, migration-owned, read-only, no source/market/account data or mutation surface.
create function public.wantiss_feature_entry_registry_v3()
returns jsonb
language sql stable security invoker
set search_path = ''
as $registry$
  select case when auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false') <> 'true'
    then jsonb_build_object('v',3,'policy','legacy_compatibility','new_release',false,'market_grant',false,
      'entries',(select jsonb_agg(jsonb_build_object('feature',feature,'entry',entry) order by feature)
      from (values
      ('woulib','legacy_source'),
      ('konsoliss','legacy_source'),
      ('stayz','legacy_source'),
      ('flyz','legacy_source'),
      ('frenzies','legacy_source'),
      ('artsLits','legacy_source'),
      ('gatherz','legacy_source'),
      ('glowz','legacy_source'),
      ('prezo','legacy_source'),
      ('goodies','legacy_goodies'),
      ('services','legacy_source'),
      ('habita','legacy_source'),
      ('rideza','legacy_source'),
      ('bidz','legacy_source'),
      ('globiz','unavailable'),
      ('streamz','unavailable'),
      ('topup','unavailable'),
      ('dealz','unavailable'),
      ('lutz','unavailable'),
      ('sourcingPlus','unavailable')
      ) as baseline(feature,entry)))
    else null end
$registry$;
revoke all on function public.wantiss_feature_entry_registry_v3() from public, anon, authenticated, service_role;
grant execute on function public.wantiss_feature_entry_registry_v3() to authenticated;
comment on function public.wantiss_feature_entry_registry_v3() is 'Phase 4.24 unified navigation registry only. Services, Habita, Rideza and Bidz use their original homepages; unconnected feature operations remain unavailable. No new market, discovery, commerce, merchant, account or release permission. Source rules and recovery routes remain authoritative. Changes require a reviewed migration and founder approval.';
