#!/usr/bin/env bash
set -euo pipefail
name="$1"
psqlq(){ docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
p="'10000000-0000-4000-8000-000000000001'"
b="'20000000-0000-4000-8000-000000000001'"
psqlq -c "update public.goodies_products set stock=0 where id=$p"
test "$(psqlq -c "select eligible from wantiss_discovery_private.goodies_availability_at('product',$p,now())")" = f
test "$(psqlq -c "select eligible from wantiss_discovery_private.goodies_availability_at('merchant',$b,now())")" = f
psqlq -c "update public.goodies_products set stock=1,is_available=true where id=$p"
test "$(psqlq -c "select eligible from wantiss_discovery_private.goodies_availability_at('product',$p,now())")" = t
echo 'PASS cross-session final-unit depletion and restock observed by product/merchant gate'
