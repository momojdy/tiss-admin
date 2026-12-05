-- Phase 5.11 live verifier: no policies inserted, no release or source writes.
do $$
declare f text;c text;m uuid;e record;r text;n int:=0;
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.feature_release_revisions)
 or exists(select 1 from wantiss_discovery_private.feature_release_current) then raise exception 'Expected gated unapproved baseline';end if;
 foreach f in array array['goodies','woulib','services','globiz','konsoliss','stayz','flyz','habita','rideza','frenzies','artsLits','streamz','gatherz','glowz','prezo','topup','dealz','bidz','lutz','sourcingPlus'] loop
  for m in select market_id from public.wantiss_shopping_markets where is_listed loop
   foreach c in array array['discover','search','viewMedia'] loop
    select * into strict e from wantiss_discovery_private.discovery_release_decision(f,m,c);
    if e.allowed or e.reason is distinct from 'RELEASE_NOT_APPROVED' or e.policy_revision is not null then raise exception 'Unapproved scope admitted';end if;
    n:=n+1;
   end loop;
  end loop;
 end loop;
 if n=0 then raise exception 'No listed market checked';end if;
 if wantiss_discovery_private.is_discovery_feature('Potssy') or wantiss_discovery_private.is_discovery_feature('More') then raise exception 'Unknown feature accepted';end if;
 for e in select w.kind,w.source_id from wantiss_discovery_private.ref_work w where w.feature='goodies' loop
   m:=wantiss_discovery_private.goodies_ref_market(e.kind,e.source_id::uuid);
   if wantiss_discovery_private.discovery_projection_revision('goodies',m) is not null or wantiss_discovery_private.goodies_candidate_is_current(e.kind,e.source_id::uuid) then raise exception 'Unapproved projection admitted';end if;
   foreach c in array array['discover','search','viewMedia'] loop
    if wantiss_discovery_private.goodies_candidate_for_surface(e.kind,e.source_id::uuid,m,c) then raise exception 'Unapproved surface admitted';end if;
   end loop;
 end loop;
 foreach r in array array['anon','authenticated','service_role'] loop
   execute format('set local role %I',r);
   begin perform * from wantiss_discovery_private.discovery_release_decision('goodies',gen_random_uuid(),'discover');raise exception 'Unexpected release access';exception when insufficient_privilege then null;end;
   begin perform * from wantiss_discovery_private.feature_release_current;raise exception 'Unexpected policy access';exception when insufficient_privilege then null;end;
   begin perform * from wantiss_discovery_private.feature_release_revisions;raise exception 'Unexpected revision access';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
 raise notice 'Checked % feature/market/capability combinations',n;
end$$;
select 'PASS: all listed feature/market/capability combinations denied without approval; unknown IDs, queued references and three-role policy access denied' as result;