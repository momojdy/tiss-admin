-- Primary-project audit only. No owning-domain rows are modified. All synthetic
-- auth/session, private policy, queue, index and cursor writes roll back.
-- Aborts if the audited gated two-reference baseline has changed.
begin;
set local lock_timeout='2s';
set local statement_timeout='20s';
create temp table phase5_results(name text,passed boolean) on commit drop;
create temp table phase5_values(key text primary key,value jsonb) on commit drop;
grant select,insert on phase5_results to authenticated;
grant select,insert,update on phase5_values to authenticated;
create function pg_temp.phase5_check(ok boolean,label text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'Audit failed: %',label;end if;insert into phase5_results values(label,true);end$$;
create function pg_temp.phase5_context() returns jsonb language sql as $$select public.wantiss_discovery_context_v1((select value #>> '{}' from phase5_values where key='market')::uuid)$$;
create function pg_temp.phase5_feed(p_cursor text default null,p_limit integer default 1) returns jsonb language sql as $$select public.wantiss_discovery_feed_v1((select value #>> '{}' from phase5_values where key='market')::uuid,jsonb_build_object('v',1,'channel','forYou','contextRevision',pg_temp.phase5_context()->>'contextRevision','limit',p_limit)||case when p_cursor is null then '{}'::jsonb else jsonb_build_object('cursor',p_cursor) end)$$;
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.feature_release_current) or (select count(*) from wantiss_discovery_private.ref_work)<>2 then raise exception 'Audited gated baseline changed';end if;
 insert into phase5_values select 'market',to_jsonb(market_id) from public.wantiss_shopping_markets where country_code='PH' and is_listed;
end$$;
insert into auth.users(id,email,email_confirmed_at,banned_until) select ('5f500005-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'phase5-audit-'||n||'@example.invalid',now(),case when n=3 then now()+interval '1 hour' else null end from generate_series(1,4)n;
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
('5f500005-0000-4000-8000-000000000011','5f500005-0000-4000-8000-000000000001',now(),now(),'aal1'),
('5f500005-0000-4000-8000-000000000012','5f500005-0000-4000-8000-000000000002',now(),now(),'aal1'),
('5f500005-0000-4000-8000-000000000013','5f500005-0000-4000-8000-000000000001',now(),now(),'aal1'),
('5f500005-0000-4000-8000-000000000014','5f500005-0000-4000-8000-000000000001',now(),now(),'aal1'),
('5f500005-0000-4000-8000-000000000015','5f500005-0000-4000-8000-000000000003',now(),now(),'aal1'),
('5f500005-0000-4000-8000-000000000016','5f500005-0000-4000-8000-000000000004',now(),now(),'aal1');
update auth.sessions set not_after=now() where id='5f500005-0000-4000-8000-000000000014';
-- The real signup trigger creates buyer mode; convert only the isolated nonbuyer fixture.
update public.account_modes set mode='business' where user_id='5f500005-0000-4000-8000-000000000004' and mode='buyer';
insert into public.account_modes(user_id,mode) values('5f500005-0000-4000-8000-000000000001','buyer'),('5f500005-0000-4000-8000-000000000002','buyer') on conflict do nothing;
set local role authenticated;
set local request.jwt.claims='{"role":"authenticated","sub":"5f500005-0000-4000-8000-000000000001","session_id":"5f500005-0000-4000-8000-000000000011"}';
do $$begin
 perform pg_temp.phase5_check(pg_temp.phase5_context()?'contextRevision','actual authenticated role obtains its server context');
 perform pg_temp.phase5_check(pg_temp.phase5_feed()->>'code'='UNAVAILABLE','gated provider is unavailable rather than fake empty');
end$$;
reset role;
do $$declare m uuid;r uuid;w record;n integer:=0;begin
 select (value #>> '{}')::uuid into m from phase5_values where key='market';
 insert into wantiss_discovery_private.feature_release_revisions(feature,market_id,revision_number,lifecycle,operational_state,allow_discover,contract_version,effective_from,approval_ref,evidence_ref,reason) values('goodies',m,1,'released','normal',true,1,now(),'ROLLBACK-ONLY-NOT-AN-APPROVAL','ROLLBACK-AUDIT','No committed release or external visibility') returning revision into r;
 insert into wantiss_discovery_private.feature_release_current values('goodies',m,r);
 update wantiss_discovery_private.source_adapters set enabled=true where feature='goodies';
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120) loop
  perform pg_temp.phase5_check(wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token),'current source projection: '||w.kind);
  perform pg_temp.phase5_check(not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token),'same claim cannot finalize twice: '||w.kind);n:=n+1;
 end loop;
 perform pg_temp.phase5_check(n=2 and (select count(*)=2 from wantiss_discovery_private.candidate_markets),'one mapping per canonical source projection');
end$$;
set local role authenticated;
do $$declare p1 jsonb;p2 jsonb;e jsonb;begin
 p1:=pg_temp.phase5_feed();insert into phase5_values values('first',p1);
 p2:=pg_temp.phase5_feed(p1->>'nextCursor');insert into phase5_values values('second',p2);
 perform pg_temp.phase5_check(jsonb_array_length(p1->'entries')=1 and jsonb_array_length(p2->'entries')=1,'real source feed returns two bounded pages');
 perform pg_temp.phase5_check(p1->>'generation'=p2->>'generation' and p1->'entries'->0->>'entryId'<>p2->'entries'->0->>'entryId','continuation preserves generation without duplicate identity');
 perform pg_temp.phase5_check((p1->>'hasMore')::boolean and not(p2->>'hasMore')::boolean,'keyset terminal continuation is truthful');
 for e in select value from jsonb_array_elements((p1->'entries')||(p2->'entries')) loop
  perform pg_temp.phase5_check(e->>'entryId'=format('[%s,%s,%s]',to_json(e->'listing'->'ref'->>'feature'),to_json(e->'listing'->'ref'->>'kind'),to_json(e->'listing'->'ref'->>'sourceId')),'canonical emitted identity: '||(e->'listing'->'ref'->>'kind'));
  perform pg_temp.phase5_check((e->'listing'->>'validUntil')::timestamptz<=(p1->>'serverTime')::timestamptz+interval '5 seconds','source validity is bounded: '||(e->'listing'->'ref'->>'kind'));
  perform pg_temp.phase5_check(e->'listing'->'media'='[]'::jsonb and not(e->'listing'?'business_id') and not(e->'listing'?'phone') and not(e->'listing'?'stock'),'projection does not expose raw merchant/contact/inventory: '||(e->'listing'->'ref'->>'kind'));
 end loop;
 perform pg_temp.phase5_check(not(p1->'entries'->0->'listing'?'price'),'merchant has no fabricated price');
 perform pg_temp.phase5_check(p2->'entries'->0->'listing'->'price'->'amount'->>'currency'='USD','product retains authoritative source currency');
 perform pg_temp.phase5_check(pg_temp.phase5_feed(gen_random_uuid()::text)->>'code'='CURSOR_EXPIRED','fabricated cursor rejected');
 perform pg_temp.phase5_check(pg_temp.phase5_feed(null,41)->>'code'='INVALID_REQUEST','over-limit page rejected');
 perform pg_temp.phase5_check(public.wantiss_discovery_feed_v1((select(value #>> '{}')::uuid from phase5_values where key='market'),jsonb_build_object('v',1,'channel','forYou','contextRevision',repeat('0',64),'limit',1))->>'code'='CONTEXT_CHANGED','client cannot forge authoritative context');
end$$;
set local request.jwt.claims='{"role":"authenticated","sub":"5f500005-0000-4000-8000-000000000002","session_id":"5f500005-0000-4000-8000-000000000012"}';
do $$begin perform pg_temp.phase5_check(pg_temp.phase5_feed((select value->>'nextCursor' from phase5_values where key='first'))->>'code'='CURSOR_EXPIRED','other-account cursor denied');end$$;
set local request.jwt.claims='{"role":"authenticated","sub":"5f500005-0000-4000-8000-000000000001","session_id":"5f500005-0000-4000-8000-000000000013"}';
do $$begin perform pg_temp.phase5_check(pg_temp.phase5_feed((select value->>'nextCursor' from phase5_values where key='first'))->>'code'='CURSOR_EXPIRED','same-account other-session cursor denied');end$$;
set local request.jwt.claims='{"role":"authenticated","sub":"5f500005-0000-4000-8000-000000000001","session_id":"5f500005-0000-4000-8000-000000000014"}';
do $$begin perform pg_temp.phase5_check(pg_temp.phase5_context()->>'code'='AUTH_REQUIRED','expired live session denied');end$$;
set local request.jwt.claims='{"role":"authenticated","sub":"5f500005-0000-4000-8000-000000000003","session_id":"5f500005-0000-4000-8000-000000000015"}';
do $$begin perform pg_temp.phase5_check(pg_temp.phase5_context()->>'code'='AUTH_REQUIRED','banned account denied');end$$;
set local request.jwt.claims='{"role":"authenticated","sub":"5f500005-0000-4000-8000-000000000004","session_id":"5f500005-0000-4000-8000-000000000016"}';
do $$begin perform pg_temp.phase5_check(pg_temp.phase5_context()->>'code'='FORBIDDEN','missing buyer entitlement denied');end$$;
reset role;
-- Append a transaction-private denied policy; never delete or mutate approval history.
insert into wantiss_discovery_private.feature_release_revisions(feature,market_id,revision_number,lifecycle,operational_state,allow_discover,contract_version,effective_from,approval_ref,evidence_ref,reason)
 select 'goodies',(value #>> '{}')::uuid,2,'released','normal',false,1,now(),'ROLLBACK-ONLY-NOT-AN-APPROVAL','ROLLBACK-AUDIT','No committed release or external visibility' from phase5_values where key='market';
update wantiss_discovery_private.feature_release_current c set revision=r.revision from wantiss_discovery_private.feature_release_revisions r where r.feature=c.feature and r.market_id=c.market_id and r.revision_number=2;
set local role authenticated;
set local request.jwt.claims='{"role":"authenticated","sub":"5f500005-0000-4000-8000-000000000001","session_id":"5f500005-0000-4000-8000-000000000011"}';
do $$begin perform pg_temp.phase5_check(pg_temp.phase5_feed()->>'code'='UNAVAILABLE','withdrawn release denies current feed');end$$;
reset role;
insert into public.wantiss_shopping_preferences(user_id,market_id) select '5f500005-0000-4000-8000-000000000001',market_id from public.wantiss_shopping_markets where country_code='HT';
set local role authenticated;
do $$begin perform pg_temp.phase5_check(pg_temp.phase5_context()->>'code'='CONTEXT_CHANGED','saved manual market overrides requested market');end$$;
reset role;
do $$declare t record;r text;begin
 foreach r in array array['anon','authenticated','service_role'] loop
  perform pg_temp.phase5_check(not has_schema_privilege(r,'wantiss_discovery_private','USAGE'),'private schema denied: '||r);
  for t in select oid from pg_proc where pronamespace='wantiss_discovery_private'::regnamespace loop
   if has_function_privilege(r,t.oid,'execute') then raise exception 'Unexpected discovery function grant';end if;
  end loop;
  for t in select oid,relrowsecurity from pg_class where relnamespace='wantiss_discovery_private'::regnamespace and relkind='r' loop
   if not t.relrowsecurity or has_table_privilege(r,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or has_any_column_privilege(r,t.oid,'SELECT,INSERT,UPDATE,REFERENCES') then raise exception 'Unexpected discovery relation access';end if;
  end loop;
  perform pg_temp.phase5_check(true,'all discovery function/table/column ACL and RLS checks: '||r);
 end loop;
end$$;
select jsonb_build_object('passed',count(*) filter(where passed),'failed',count(*) filter(where not passed),'checks',jsonb_agg(name)) as phase5_primary_audit from phase5_results;
rollback;
