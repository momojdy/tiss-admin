\set ON_ERROR_STOP on
begin;
create function pg_temp.policy(p_lifecycle text,p_state text,p_discover boolean,p_search boolean,p_media boolean,p_version integer,p_start timestamptz,p_end timestamptz) returns uuid language plpgsql as $$
declare v uuid;n bigint;
begin
 select coalesce(max(revision_number),0)+1 into n from wantiss_discovery_private.feature_release_revisions where feature='goodies' and market_id='30000000-0000-4000-8000-000000000001';
 insert into wantiss_discovery_private.feature_release_revisions(feature,market_id,revision_number,lifecycle,operational_state,allow_discover,allow_search,allow_media,contract_version,effective_from,effective_until,approval_ref,evidence_ref,reason)
 values('goodies','30000000-0000-4000-8000-000000000001',n,p_lifecycle,p_state,p_discover,p_search,p_media,p_version,p_start,p_end,'fixture only','fixture only','Isolated fixture only') returning revision into v;
 insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001',v)
 on conflict(feature,market_id) do update set revision=excluded.revision;
 return v;
end$$;
create function pg_temp.expect(p_feature text,p_market uuid,p_cap text,p_allowed boolean,p_reason text) returns void language plpgsql as $$
declare r record;begin
 select * into strict r from wantiss_discovery_private.discovery_release_decision(p_feature,p_market,p_cap);
 if r.allowed is distinct from p_allowed or r.reason is distinct from p_reason then raise exception 'Release gate mismatch % % %: %',p_feature,p_market,p_cap,r;end if;
end$$;
do $$declare f text;c text;begin
 foreach f in array array['goodies','woulib','services','globiz','konsoliss','stayz','flyz','habita','rideza','frenzies','artsLits','streamz','gatherz','glowz','prezo','topup','dealz','bidz','lutz','sourcingPlus'] loop
 foreach c in array array['discover','search','viewMedia'] loop
 perform pg_temp.expect(f,'30000000-0000-4000-8000-000000000001',c,false,'RELEASE_NOT_APPROVED');
 end loop;end loop;
 if wantiss_discovery_private.is_discovery_feature('Goodies') or wantiss_discovery_private.is_discovery_feature('Potssy') or wantiss_discovery_private.is_discovery_feature('More') or wantiss_discovery_private.is_discovery_feature(null) then raise exception 'unknown feature accepted';end if;
end$$;
select 'PASS 1 all 20 canonical features fail closed across three capabilities; aliases/utilities unknown';
select pg_temp.expect('goodies',null,'discover',false,'MARKET_UNAVAILABLE');
select pg_temp.expect('unknown','30000000-0000-4000-8000-000000000001','discover',false,'NOT_FOUND');
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','purchase',false,'NOT_FOUND');
select 'PASS 2 missing market and unknown feature/capability rejected';
update wantiss_discovery_private.source_adapters set enabled=true;
create temp table claims as select * from wantiss_discovery_private.claim_goodies_refs(50,120);
create temp table rev as select * from wantiss_discovery_private.goodies_ref_revision('product','10000000-0000-4000-8000-000000000001');
do $$declare w record;r record;begin select * into strict w from claims where kind='product';select * into strict r from rev;
 if wantiss_discovery_private.lock_current_goodies_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision) then raise exception 'adapter enabled bypass';end if;
 if not wantiss_discovery_private.retry_goodies_ref(w.kind,w.source_id::uuid,w.token,w.claim_token,'RELEASE_BLOCKED',1) then raise exception 'release retry';end if;
end$$;
select 'PASS 3 enabled adapter and active live merchant do not imply release; blocked ref retry';
do $$declare x text;begin
 foreach x in array array['planned','development','retired'] loop
 perform pg_temp.policy(x,'normal',true,true,true,1,now()-interval '1 day',null);
 perform pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','discover',false,'COMING_SOON');
 end loop;
 perform pg_temp.policy('internal_preview','normal',true,true,true,1,now()-interval '1 day',null);
 perform pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','search',false,'PREVIEW_ONLY');
 perform pg_temp.policy('limited_release','normal',true,true,true,1,now()-interval '1 day',null);
 perform pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','discover',false,'PILOT_ONLY');
end$$;
select 'PASS 4 all nonreleased lifecycles deny public discovery including pilot/preview';
do $$declare x text;begin
 foreach x in array array['maintenance','emergency_stop','degraded'] loop
 perform pg_temp.policy('released',x,true,true,true,1,now()-interval '1 day',null);
 perform pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','discover',false,case when x='degraded' then 'TEMPORARILY_UNAVAILABLE' else 'MAINTENANCE' end);
 end loop;end$$;
select 'PASS 5 operational denial overrides released lifecycle';
select pg_temp.policy('released','normal',true,true,true,2,now()-interval '1 day',null);
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','discover',false,'UPDATE_REQUIRED');
select pg_temp.policy('released','normal',true,true,true,1,now()+interval '1 second',null);
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','discover',false,'RELEASE_NOT_EFFECTIVE');
select pg_temp.policy('released','normal',true,true,true,1,now()-interval '1 day',now());
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','search',false,'RELEASE_NOT_EFFECTIVE');
select 'PASS 6 unsupported contract, future start and exclusive expiry denied';
do $$begin
 begin insert into wantiss_discovery_private.feature_release_revisions(feature,market_id,revision_number,lifecycle,operational_state,contract_version,effective_from,reason) values('goodies','30000000-0000-4000-8000-000000000001',999,'released','normal',1,now(),'No approval');raise exception 'missing evidence accepted';exception when check_violation then null;end;
end$$;
select 'PASS 7 released revision requires explicit approval/evidence reference';
select pg_temp.policy('released','normal',false,true,false,1,now(),now()+interval '1 day');
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','search',true,'AVAILABLE');
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','discover',false,'CAPABILITY_DENIED');
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','viewMedia',false,'CAPABILITY_DENIED');
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000002','search',false,'RELEASE_NOT_APPROVED');
select 'PASS 8 search-only policy does not grant discover/media or another market';
update public.wantiss_shopping_markets set is_listed=false where country_code='PH';
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','search',false,'MARKET_UNAVAILABLE');
update public.wantiss_shopping_markets set is_listed=true where country_code='PH';
select pg_temp.expect('goodies','30000000-0000-4000-8000-000000000001','search',true,'AVAILABLE');
select 'PASS 9 catalogue delist overrides release, relist rechecks policy';
-- Synthetic current candidate with exact release binding.
do $$declare r record;w record;v uuid;begin
 select * into strict r from wantiss_discovery_private.goodies_ref_revision('product','10000000-0000-4000-8000-000000000001');
 select revision into strict v from wantiss_discovery_private.feature_release_current where feature='goodies';
 update wantiss_discovery_private.ref_work set dirty=false,claim_token=null,lease_until=null,completed_at=clock_timestamp() where kind='product' returning * into w;
 insert into wantiss_discovery_private.candidates(feature,kind,source_id,ref_token,adapter_version,source_revision,source_updated_at,search_title,merchant_source_id) values('goodies','product',w.source_id,w.token,1,r.source_revision,clock_timestamp(),'Synthetic',r.business_id::text);
 insert into wantiss_discovery_private.candidate_scopes values('goodies','product',w.source_id,'goodiesMerchant',r.business_id::text,r.scope_token);
 insert into wantiss_discovery_private.candidate_markets values('goodies','product',w.source_id,'30000000-0000-4000-8000-000000000001');
 if wantiss_discovery_private.goodies_candidate_is_current('product',w.source_id::uuid) then raise exception 'unbound candidate admitted';end if;
 update wantiss_discovery_private.candidates set release_revision=v where kind='product';
 if not wantiss_discovery_private.goodies_candidate_for_surface('product',w.source_id::uuid,'30000000-0000-4000-8000-000000000001','search') or wantiss_discovery_private.goodies_candidate_for_market('product',w.source_id::uuid,'30000000-0000-4000-8000-000000000001') or wantiss_discovery_private.goodies_candidate_for_surface('product',w.source_id::uuid,'30000000-0000-4000-8000-000000000001','viewMedia') then raise exception 'surface gate';end if;
end$$;
select 'PASS 10 candidate requires release revision and exact surface capability';
create temp table old_release as select revision from wantiss_discovery_private.feature_release_current;
select pg_temp.policy('released','emergency_stop',true,true,true,1,now(),null);
do $$begin
 if wantiss_discovery_private.goodies_candidate_is_current('product','10000000-0000-4000-8000-000000000001') or not exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'pause must hide not delete';end if;
end$$;
select 'PASS 11 emergency stop immediately suppresses candidate without source deletion';
select pg_temp.policy('released','normal',true,true,true,1,now(),null);
do $$begin
 if wantiss_discovery_private.goodies_candidate_is_current('product','10000000-0000-4000-8000-000000000001') then raise exception 'stale revision resurrected';end if;
 begin update wantiss_discovery_private.feature_release_current set revision=(select revision from old_release);raise exception 'pointer rewind accepted';exception when sqlstate '55000' then null;end;
 begin update wantiss_discovery_private.feature_release_revisions set reason='rewrite';raise exception 'revision mutation accepted';exception when sqlstate '55000' then null;end;
end$$;
select 'PASS 12 restoration requires fresh candidate policy revision; history immutable and no pointer rewind';
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
truncate claims;insert into claims select * from wantiss_discovery_private.claim_goodies_refs(50,120);
truncate rev;insert into rev select * from wantiss_discovery_private.goodies_ref_revision('product','10000000-0000-4000-8000-000000000001');
do $$declare w record;r record;v uuid;begin
 select * into strict w from claims where kind='product';select * into strict r from rev;select revision into strict v from wantiss_discovery_private.feature_release_current;
 if wantiss_discovery_private.lock_current_goodies_release_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision,'30000000-0000-4000-8000-000000000001',(select revision from old_release)) or not wantiss_discovery_private.lock_current_goodies_release_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision,'30000000-0000-4000-8000-000000000001',v) then raise exception 'release claim revision binding';end if;
end$$;
select 'PASS 13 positive worker guard binds exact current release revision';
update public.businesses set verification='restricted' where id='20000000-0000-4000-8000-000000000001';
do $$declare w record;r record;begin select * into strict w from claims where kind='product';select * into strict r from rev;
 if wantiss_discovery_private.lock_current_goodies_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision) then raise exception 'release bypasses restriction';end if;
end$$;
select 'PASS 14 release never overrides existing merchant/source gates';
create role fixture_release_limited nologin;
grant usage on schema public,wantiss_discovery_private to fixture_release_limited;
grant select on public.wantiss_shopping_markets,wantiss_discovery_private.feature_release_current,wantiss_discovery_private.feature_release_revisions to fixture_release_limited;
grant execute on function wantiss_discovery_private.discovery_release_decision(text,uuid,text),wantiss_discovery_private.is_discovery_feature(text) to fixture_release_limited;
set local role fixture_release_limited;
do $$begin begin perform * from wantiss_discovery_private.discovery_release_decision('goodies','30000000-0000-4000-8000-000000000001','search');raise exception 'RLS hidden policy accepted';exception when insufficient_privilege then null;end;end$$;
reset role;
select 'PASS 15 nonauthoritative RLS visibility fails closed';
do $$declare r text;begin foreach r in array array['anon','authenticated','service_role'] loop
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' and has_function_privilege(r,p.oid,'EXECUTE')) then raise exception 'unexpected grant %',r;end if;
 if has_table_privilege(r,'wantiss_discovery_private.feature_release_current','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or has_table_privilege(r,'wantiss_discovery_private.feature_release_revisions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then raise exception 'unexpected release table grant';end if;
 execute format('set local role %I',r);
 begin perform * from wantiss_discovery_private.discovery_release_decision('goodies',gen_random_uuid(),'discover');raise exception 'unexpected access';exception when insufficient_privilege then null;end;
 begin insert into wantiss_discovery_private.feature_release_current values('goodies',gen_random_uuid(),gen_random_uuid());raise exception 'unexpected write';exception when insufficient_privilege then null;end;
 reset role;end loop;end$$;
select 'PASS 16 client roles cannot read, publish or change release policy';
rollback;
do $$begin if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.feature_release_revisions) or exists(select 1 from wantiss_discovery_private.feature_release_current) then raise exception 'fixture residue';end if;end$$;
select 'PASS 17 rollback restores empty unapproved registry and gated adapters';
