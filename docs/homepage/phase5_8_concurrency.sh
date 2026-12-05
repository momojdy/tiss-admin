#!/usr/bin/env bash
set -euo pipefail
name="$1"
psqlq(){ docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
p="'20000000-0000-4000-8000-000000000001'"
psqlq -c "update public.wantiss_shopping_markets set is_listed=false where country_code='PH'"
test "$(psqlq -c "select eligible from wantiss_discovery_private.goodies_regional_eligibility($p)")" = f
psqlq -c "update public.wantiss_shopping_markets set is_listed=true where country_code='PH'"
test "$(psqlq -c "select eligible from wantiss_discovery_private.goodies_regional_eligibility($p)")" = t
echo 'PASS cross-session committed delist and relist observed without source fanout'
