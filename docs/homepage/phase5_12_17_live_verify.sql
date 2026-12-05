-- 5.12–5.17 live verification: no account fixtures, provider/policy enables, source DML or cursor writes.
do $$
declare m uuid; r text; j jsonb; p jsonb; h jsonb;
begin
 h:=wantiss_discovery_private.discovery_health();
 if (h->>'enabledAdapters')::int<>0 or (h->>'candidates')::int<>0 or exists(select 1 from wantiss_discovery_private.feature_release_current) or exists(select 1 from wantiss_discovery_private.feed_cursors) then raise exception 'Expected gated baseline';end if;
 select market_id into strict m from public.wantiss_shopping_markets where country_code='HT' and is_listed;
 perform pg_catalog.set_config('request.jwt.claims','{}',true);
 perform pg_catalog.set_config('request.jwt.claim.sub','',true);
 perform pg_catalog.set_config('request.jwt.claim','',true);
 set local role authenticated;
 j:=public.wantiss_discovery_context_v1(m);
 if j->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Missing authenticated session not denied';end if;
 p:=jsonb_build_object('v',1,'channel','forYou','contextRevision',repeat('a',64),'limit',1);
 j:=public.wantiss_discovery_feed_v1(m,p);
 if j->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'Missing feed session not denied';end if;
 j:=public.wantiss_discovery_feed_v1(m,p||'{"limit":41}');
 if j->>'code' is distinct from 'INVALID_REQUEST' then raise exception 'Invalid request accepted';end if;
 reset role;
 foreach r in array array['anon','service_role'] loop
   execute format('set local role %I',r);
   begin perform public.wantiss_discovery_context_v1(m);raise exception 'Gateway access unexpectedly granted';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
 foreach r in array array['anon','authenticated','service_role'] loop
   execute format('set local role %I',r);
   begin perform * from wantiss_discovery_private.feed_cursors;raise exception 'Cursor access unexpectedly granted';exception when insufficient_privilege then null;end;
   begin perform wantiss_discovery_private.discovery_health();raise exception 'Health access unexpectedly granted';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
 if exists(select 1 from wantiss_discovery_private.feed_cursors) then raise exception 'Unexpected cursor persisted';end if;
end$$;
select 'PASS: live gated baseline, no-session gateway denial, invalid request, direct role denial, no cursor persistence' as result;