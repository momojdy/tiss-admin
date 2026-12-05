#!/usr/bin/env bash
# Disposable PostgreSQL only. Independent sessions and server-clock transitions.
set -euo pipefail
name="$1"
psqlq(){ docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
p="'20000000-0000-4000-8000-000000000001'"
psqlq -c "insert into public.wantiss_admin_account_restrictions(target_user_id,kind,scope,starts_at,ends_at) values('40000000-0000-4000-8000-000000000001','Suspension','all',clock_timestamp()+interval '2 seconds',clock_timestamp()+interval '5 seconds')"
test "$(psqlq -c "select eligible from wantiss_discovery_private.goodies_merchant_eligibility($p)")" = t
sleep 2.3
test "$(psqlq -c "select eligible from wantiss_discovery_private.goodies_merchant_eligibility($p)")" = f
echo 'PASS scheduled restriction starts without DML'
sleep 3
test "$(psqlq -c "select eligible from wantiss_discovery_private.goodies_merchant_eligibility($p)")" = t
echo 'PASS scheduled restriction expires without DML'
psqlq -c "delete from public.wantiss_admin_account_restrictions"
