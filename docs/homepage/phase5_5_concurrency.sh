#!/usr/bin/env bash
# Disposable fixture only; two real PostgreSQL sessions. No live DB connection.
set -euo pipefail
name="$1"
psqlq(){ docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
psqlq <<'SQL'
update wantiss_discovery_private.source_adapters set enabled=true;
SQL
# First claimant holds row locks; second skips locked work instead of double-claiming.
psqlq <<'SQL' > /tmp/discovery-first-claim-"$name".log &
begin;
select count(*) from wantiss_discovery_private.claim_goodies_refs(50,120);
select pg_advisory_xact_lock(55001);
select pg_sleep(4);
commit;
SQL
pid=$!
locked=0
for i in $(seq 1 30); do
  if [[ "$(psqlq -c "select count(*) from pg_locks where locktype='advisory' and objid=55001 and granted")" == 1 ]]; then locked=1;break;fi
  sleep .1
done
test "$locked" -eq 1
test "$(psqlq -c 'select count(*) from wantiss_discovery_private.claim_goodies_refs(50,120)')" = 0
wait "$pid"
test "$(head -n 1 /tmp/discovery-first-claim-"$name".log)" = 2
echo 'PASS concurrent claim: SKIP LOCKED prevents double claim'
psqlq <<'SQL'
create table public.fixture_old_claim as select w.kind,w.source_id,w.token,w.claim_token,r.* from wantiss_discovery_private.ref_work w cross join lateral wantiss_discovery_private.goodies_ref_revision(w.kind,w.source_id::uuid) r where w.kind='product';
SQL
# A committed source edit supersedes the worker snapshot captured by a prior session.
psqlq -c "update public.goodies_products set stock=stock-1 where id='10000000-0000-4000-8000-000000000001'"
test "$(psqlq -c 'select wantiss_discovery_private.lock_current_goodies_claim(kind,source_id::uuid,token,claim_token,business_id,scope_token,source_revision) from public.fixture_old_claim')" = f
echo 'PASS cross-session source revision invalidates prior claim'
psqlq <<'SQL'
update wantiss_discovery_private.source_adapters set enabled=false;
drop table public.fixture_old_claim;
SQL
test "$(psqlq -c 'select count(*) from wantiss_discovery_private.claim_goodies_refs(50,120)')" = 0
echo 'PASS disabled adapter blocks further claims'
rm -f /tmp/discovery-first-claim-"$name".log
