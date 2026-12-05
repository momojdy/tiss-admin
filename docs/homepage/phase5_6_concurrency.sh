#!/usr/bin/env bash
# Disposable PostgreSQL only; each command opens an independent session.
set -euo pipefail
name="$1"
psqlq(){ docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
psqlq <<'SQL'
update wantiss_discovery_private.source_adapters set enabled=true;
create table public.fixture_delete_claim as
select w.*,r.business_id,r.scope_token,r.source_revision
from wantiss_discovery_private.claim_goodies_refs(50,120) w
cross join lateral wantiss_discovery_private.goodies_ref_revision(w.kind,w.source_id::uuid) r
where w.kind='product';
SQL
test "$(psqlq -c 'select count(*) from public.fixture_delete_claim')" = 1
psqlq -c "delete from public.goodies_products where id='10000000-0000-4000-8000-000000000001'"
test "$(psqlq -c 'select wantiss_discovery_private.lock_current_goodies_claim(kind,source_id::uuid,token,claim_token,business_id,scope_token,source_revision) from public.fixture_delete_claim')" = f
test "$(psqlq -c 'select wantiss_discovery_private.finish_goodies_withdrawal(kind,source_id::uuid,token,claim_token) from public.fixture_delete_claim')" = f
echo 'PASS cross-session hard delete defeats previous positive and negative claims'
psqlq <<'SQL'
create table public.fixture_missing_claim as select * from wantiss_discovery_private.claim_goodies_refs(50,120) where kind='product';
SQL
test "$(psqlq -c 'select count(*) from public.fixture_missing_claim')" = 1
psqlq <<'SQL'
insert into public.goodies_products(id,business_id) values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
update public.goodies_products set review_status='approved',is_available=true where id='10000000-0000-4000-8000-000000000001';
SQL
test "$(psqlq -c 'select wantiss_discovery_private.finish_goodies_withdrawal(kind,source_id::uuid,token,claim_token) from public.fixture_missing_claim')" = f
test "$(psqlq -c "select count(*) from wantiss_discovery_private.ref_work w join public.fixture_missing_claim c using(feature,kind,source_id) where w.dirty and w.token<>c.token and w.claim_token is null")" = 1
echo 'PASS cross-session same-ID republication defeats earlier absence claim'
psqlq <<'SQL'
update wantiss_discovery_private.source_adapters set enabled=false;
drop table public.fixture_delete_claim,public.fixture_missing_claim;
SQL
test "$(psqlq -c 'select count(*) from wantiss_discovery_private.candidates')" = 0
echo 'PASS disposable concurrency run leaves no public candidates'
