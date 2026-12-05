#!/usr/bin/env bash
# Disposable PostgreSQL only. A policy pointer lock serializes new projection.
set -euo pipefail
name="$1"
psqlq(){ docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
psqlq <<'SQL'
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,contract_version,effective_from,approval_ref,evidence_ref,reason) values
('70000000-0000-4000-8000-000000000001','goodies','30000000-0000-4000-8000-000000000001',1,'released','normal',true,1,now(),'fixture only','fixture only','fixture only'),
('70000000-0000-4000-8000-000000000002','goodies','30000000-0000-4000-8000-000000000001',2,'released','emergency_stop',true,1,now(),'fixture only','fixture only','fixture only');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001');
SQL
psqlq <<'SQL' >/tmp/release-lock-"$name".log &
begin;
select wantiss_discovery_private.lock_discovery_release('goodies','30000000-0000-4000-8000-000000000001');
select pg_advisory_xact_lock(55110);
select pg_sleep(3);
commit;
SQL
pid=$!
locked=0
for i in $(seq 1 30); do
 if [[ "$(psqlq -c "select count(*) from pg_locks where locktype='advisory' and objid=55110 and granted")" == 1 ]]; then locked=1;break;fi
 sleep .1
done
test "$locked" -eq 1
if psqlq -c "set lock_timeout='250ms'; update wantiss_discovery_private.feature_release_current set revision='70000000-0000-4000-8000-000000000002'" >/dev/null 2>&1; then echo 'unexpected concurrent policy switch';exit 1;fi
wait "$pid"
test "$(head -n 1 /tmp/release-lock-"$name".log)" = '70000000-0000-4000-8000-000000000001'
psqlq -c "update wantiss_discovery_private.feature_release_current set revision='70000000-0000-4000-8000-000000000002'"
test "$(psqlq -c "select allowed from wantiss_discovery_private.discovery_release_decision('goodies','30000000-0000-4000-8000-000000000001','discover')")" = f
echo 'PASS cross-session pointer switch waits for projection lock; committed emergency stop denies'
rm -f /tmp/release-lock-"$name".log
# Fixture-only disposable database will be destroyed by CI; no live data.
