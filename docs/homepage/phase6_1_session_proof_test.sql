\set ON_ERROR_STOP on
begin;
-- The disposable Auth stub omits this real Supabase column.
alter table auth.users add column if not exists email_confirmed_at timestamptz;
insert into wantiss_discovery_private.goodies_preview_session_proof(challenge_hash,account_id,expires_at)
values(encode(sha256(convert_to('62000000-0000-4000-8000-000000000001','UTF8')),'hex'),'80000000-0000-4000-8000-000000000001',now()+interval '10 minutes');
select set_config('request.jwt.claims','{}',true);
set local role authenticated;
do $test$begin
 if public.wantiss_goodies_preview_proof_v1('62000000-0000-4000-8000-000000000001')->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'missing session admitted';end if;
end$test$;
reset role;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000002","session_id":"81000000-0000-4000-8000-000000000002"}',true);
set local role authenticated;
do $test$begin
 if public.wantiss_goodies_preview_proof_v1('62000000-0000-4000-8000-000000000001')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'foreign account claimed proof';end if;
end$test$;
reset role;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000002"}',true);
do $test$begin
 if public.wantiss_goodies_preview_proof_v1('62000000-0000-4000-8000-000000000001')->>'code' is distinct from 'FORBIDDEN' then raise exception 'foreign session claimed proof';end if;
end$test$;
select 'PASS 6.1-proof-1 missing, foreign account and foreign session denied';
-- Disposable fixture users may omit confirmation; explicitly establish it.
update auth.users set email_confirmed_at=now() where id='80000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $test$begin
 if public.wantiss_goodies_preview_proof_v1('62000000-0000-4000-8000-000000000002')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'unknown challenge admitted';end if;
 if public.wantiss_goodies_preview_proof_v1('62000000-0000-4000-8000-000000000001')->>'code' is distinct from 'VERIFIED' then raise exception 'valid challenge denied';end if;
 if public.wantiss_goodies_preview_proof_v1('62000000-0000-4000-8000-000000000001')->>'code' is distinct from 'VERIFIED' then raise exception 'same-session retry not idempotent';end if;
end$test$;
reset role;
do $test$begin
 if not exists(select 1 from wantiss_discovery_private.goodies_preview_session_proof where verified_session_id='81000000-0000-4000-8000-000000000001' and verified_at is not null) then raise exception 'exact session not recorded';end if;
end$test$;
insert into auth.sessions(id,user_id) values('81000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000003"}',true);
do $test$begin
 if public.wantiss_goodies_preview_proof_v1('62000000-0000-4000-8000-000000000001')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'second session stole proof';end if;
end$test$;
select 'PASS 6.1-proof-2 exact session recorded, same-session retry idempotent, other session rejected';
update wantiss_discovery_private.goodies_preview_session_proof set expires_at=now()-interval '1 second';
select set_config('request.jwt.claims','{"role":"authenticated","sub":"80000000-0000-4000-8000-000000000001","session_id":"81000000-0000-4000-8000-000000000001"}',true);
do $test$declare r text;begin
 if public.wantiss_goodies_preview_proof_v1('62000000-0000-4000-8000-000000000001')->>'code' is distinct from 'UNAVAILABLE' then raise exception 'expired challenge admitted';end if;
 foreach r in array array['anon','authenticated','service_role'] loop
 if has_table_privilege(r,'wantiss_discovery_private.goodies_preview_session_proof','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(r,'wantiss_discovery_private.goodies_preview_session_proof','SELECT,INSERT,UPDATE,REFERENCES') or has_function_privilege(r,'public.wantiss_goodies_preview_proof_v1(uuid)','EXECUTE') is distinct from (r='authenticated') or has_function_privilege(r,'private.wantiss_goodies_preview_proof_v1(uuid)','EXECUTE') is distinct from (r='authenticated') then raise exception 'proof access grant mismatch %',r;end if;
 end loop;
 if exists(select 1 from wantiss_discovery_private.goodies_preview_audience) or exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode) or exists(select 1 from wantiss_discovery_private.feature_release_current) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) then raise exception 'proof activated discovery';end if;
end$test$;
select 'PASS 6.1-proof-3 expiry, privilege isolation and zero discovery activation';
rollback;
