#!/usr/bin/env bash
set -euo pipefail
name="$1"
psqlq(){ docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
p="'10000000-0000-4000-8000-000000000001'"
psqlq -c "update public.goodies_products set price=7.01 where id=$p"
test "$(psqlq -c "select wantiss_discovery_private.goodies_base_price('product',$p)->'amount'->>'minor'")" = 701
psqlq -c "update public.goodies_products set price=7.02 where id=$p"
test "$(psqlq -c "select wantiss_discovery_private.goodies_base_price('product',$p)->'amount'->>'minor'")" = 702
echo 'PASS independent sessions see committed source price edits'
