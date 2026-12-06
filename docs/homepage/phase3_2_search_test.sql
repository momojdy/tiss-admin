\set ON_ERROR_STOP on
-- Disposable only; fixture release authority never leaves this transaction.
select pg_sleep(case when extract(second from clock_timestamp())>=50
 then 61-extract(second from clock_timestamp()) else 0 end);
begin;
create function pg_temp.search(q text, page_limit integer default 20, cursor_token text default null)
returns jsonb language sql as $$
 select public.wantiss_discovery_search_v1('30000000-0000-4000-8000-000000000001',
   jsonb_strip_nulls(jsonb_build_object('v',1,'query',q,'limit',page_limit,'cursor',cursor_token,
    'contextRevision',public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001')->>'contextRevision')))
$$;
create function pg_temp.buyer(s uuid default '81000000-0000-4000-8000-000000000001')
returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('role','authenticated',
  'sub','80000000-0000-4000-8000-000000000001','session_id',s)::text,true)::text
$$;
select pg_temp.buyer();
set local role authenticated;
do $$begin
 if pg_temp.search('pizza')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'closed release admitted'; end if;
 if pg_temp.search('   ')->>'code' is distinct from 'INVALID_REQUEST'
 or pg_temp.search(repeat('a',97))->>'code' is distinct from 'INVALID_REQUEST'
 or pg_temp.search('1 2 3 4 5 6 7 8 9')->>'code' is distinct from 'INVALID_REQUEST'
 or pg_temp.search('pizza',21)->>'code' is distinct from 'INVALID_REQUEST'
 then raise exception 'invalid request admitted'; end if;
end$$;
reset role;
do $$declare role_name text; begin
 foreach role_name in array array['anon','authenticated','service_role'] loop
  if has_table_privilege(role_name,'wantiss_discovery_private.search_cursors','SELECT')
  or has_table_privilege(role_name,'wantiss_discovery_private.search_budgets','SELECT')
  or has_function_privilege(role_name,'public.wantiss_discovery_search_v1(uuid,jsonb)','EXECUTE') is distinct from (role_name='authenticated')
  then raise exception 'unexpected privileges for %',role_name; end if;
 end loop;
end$$;
select 'PASS 3.2 closed release, query limits, and private database grants';

insert into wantiss_discovery_private.feature_release_revisions
(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_search,contract_version,effective_from,approval_ref,evidence_ref,reason)
values('70000000-0000-4000-8000-000000000302','goodies','30000000-0000-4000-8000-000000000001',302,'released','normal',true,1,now(),'fixture','fixture','search-only fixture');
insert into wantiss_discovery_private.feature_release_current values
('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000302');
update wantiss_discovery_private.source_adapters set enabled=true where feature='goodies';
update public.goodies_products set name='Market pizza',description='goût créole 20% discount',updated_at=now()
where id='10000000-0000-4000-8000-000000000001';
do $$declare w record; begin
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120)
 where source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') loop
  if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'projection failed'; end if;
 end loop;
end$$;
set local role authenticated;
do $$declare result jsonb; begin
 result:=pg_temp.search('MARKET pizza');
 if (result->'entries'->0->'listing'->>'title') is distinct from 'Market pizza'
 or result->>'surface' is distinct from 'search'
 or result->'entries'->0->'listing'?'description' then raise exception 'title search or private projection failed %',result; end if;
 result:=pg_temp.search('Fixture créole 20%');
 if jsonb_array_length(result->'entries') is distinct from 1 or result->'entries'->0->'listing'->>'title' is distinct from 'Market pizza' then
  raise exception 'merchant/description/literal Unicode matching failed %',result;
 end if;
 if jsonb_array_length(pg_temp.search('Fixture store')->'entries') is distinct from 2
 or jsonb_array_length(pg_temp.search('20_')->'entries') is distinct from 0
 or jsonb_array_length(pg_temp.search('notpresent')->'entries') is distinct from 0 then raise exception 'merchant or literal empty match failed'; end if;
 if public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object(
  'v',1,'channel','forYou','limit',1,'contextRevision',result->>'contextRevision'))->>'code' is distinct from 'UNAVAILABLE' then
  raise exception 'search-only release activated the discovery feed';
 end if;
end$$;
reset role;
select 'PASS 3.2 product name, merchant name, description, Unicode, literal punctuation and search-only gating';

set local role authenticated;
do $$declare revision text; begin
 revision:=pg_temp.search('pizza')->>'contextRevision';
 if public.wantiss_discovery_search_v1('30000000-0000-4000-8000-000000000002',
   jsonb_build_object('v',1,'query','pizza','limit',1,'contextRevision',revision))->>'code' is distinct from 'CONTEXT_CHANGED' then
  raise exception 'cross-market context accepted';
 end if;
 revision:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000002')->>'contextRevision';
 if public.wantiss_discovery_search_v1('30000000-0000-4000-8000-000000000002',
   jsonb_build_object('v',1,'query','pizza','limit',1,'contextRevision',revision))->>'code' is distinct from 'UNAVAILABLE' then
  raise exception 'search leaked into an unreleased market';
 end if;
end$$;
reset role;
select 'PASS 3.2 market context isolation and unreleased-market denial';

insert into auth.sessions(id,user_id) values('81000000-0000-4000-8000-000000000302','80000000-0000-4000-8000-000000000001');
set local role authenticated;
do $$declare first_page jsonb; next_page jsonb; saved text; begin
 first_page:=pg_temp.search('fixture',1);
 saved:=first_page->>'nextCursor';
 if saved is null or first_page->>'hasMore' is distinct from 'true' then raise exception 'first page missing cursor %',first_page; end if;
 next_page:=pg_temp.search('FIXTURE',1,saved);
 if next_page->'entries'->0->>'entryId' is null
 or next_page->'entries'->0->>'entryId' is not distinct from first_page->'entries'->0->>'entryId'
 or next_page->>'hasMore' is distinct from 'false' then raise exception 'unstable cursor %',next_page; end if;
 if pg_temp.search('market',1,saved)->>'code' is distinct from 'CURSOR_EXPIRED' then raise exception 'query binding missing'; end if;
 perform pg_temp.buyer('81000000-0000-4000-8000-000000000302');
 if pg_temp.search('fixture',1,saved)->>'code' is distinct from 'CURSOR_EXPIRED' then raise exception 'session binding missing'; end if;
 perform pg_temp.buyer();
end$$;
reset role;
select 'PASS 3.2 stable pages, normalized continuation, query and session binding';

delete from wantiss_discovery_private.search_budgets;
savepoint draft_edit;
update public.goodies_products set description='private draft term',review_status='pending',is_available=false,updated_at=now()
where id='10000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$begin
 if jsonb_array_length(pg_temp.search('draft term')->'entries') is distinct from 0
 or jsonb_array_length(pg_temp.search('20%')->'entries') is distinct from 0 then
  raise exception 'pending or stale description leaked';
 end if;
end$$;
reset role;
rollback to draft_edit;
release draft_edit;
select 'PASS 3.2 pending merchant edits suppress old and new description matches';

update public.goodies_products set is_available=false,updated_at=now() where id='10000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$begin
 if jsonb_array_length(pg_temp.search('20%')->'entries') is distinct from 0 then raise exception 'withdrawn description leaked'; end if;
 for i in 1..20 loop
  exit when pg_temp.search('test')->>'code'='RATE_LIMITED';
  if i=20 then raise exception 'session budget was not enforced'; end if;
 end loop;
end$$;
reset role;
select 'PASS 3.2 vendor withdrawal and bounded per-session requests';

delete from wantiss_discovery_private.feature_release_current where feature='goodies';
set local role authenticated;
do $$begin
 if pg_temp.search('pizza')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'revoked search admitted'; end if;
end$$;
reset role;
rollback;
select 'PASS 3.2 capability revoked immediately and fixtures rolled back';
