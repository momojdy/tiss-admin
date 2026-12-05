-- Phase 6.1 live verifier. No release, worker, media, source or account writes.
do $$
declare m uuid;j jsonb;role_name text;
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.feature_release_current)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.goodies_media_dimensions) then raise exception 'Expected gated baseline';end if;
 if exists(select 1 from public.wantiss_shopping_markets m cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,'discover') d where m.is_listed and (d.allowed or d.reason is distinct from 'RELEASE_NOT_APPROVED')) then raise exception 'Unapproved market admitted';end if;
 select market_id into strict m from public.wantiss_shopping_markets where country_code='HT' and is_listed;
 perform set_config('request.jwt.claims','{}',true);perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claim','',true);
 set local role authenticated;
 j:=public.wantiss_goodies_discovery_route_v1(m,repeat('a',64),'product',gen_random_uuid(),repeat('b',64));
 if j->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Route without session accepted';end if;
 begin perform public.wantiss_goodies_discovery_admin_v1();raise exception 'Admin without session accepted';exception when sqlstate '28000' then null;end;
 reset role;
 foreach role_name in array array['anon','authenticated','service_role'] loop
 execute format('set local role %I',role_name);
 begin perform * from wantiss_discovery_private.goodies_media_dimensions;raise exception 'Direct media access';exception when insufficient_privilege then null;end;
 reset role;end loop;
end$$;
select 'PASS no-session route/admin denied and direct media access denied; unapproved markets gated' as result;