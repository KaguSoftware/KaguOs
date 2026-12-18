#!/usr/bin/env bash
# Runs the Finance v2 database safety tests in a throwaway Postgres container
# (Supabase's own image). Never touches a hosted project.
#
# Applies fixture.sql (the slice of Kagu OS the migrations touch), then 0091,
# 0092, 0093, and 0092 a second time (idempotency), runs the safety tests, and
# finally loads scripts/seed-finance-dev.sql to prove the dev seed fits the schema.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
name="kagu-finance-db-test"
image="public.ecr.aws/supabase/postgres:17.6.1.171"
psql_in() { docker exec -i "$name" psql -d postgres -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

docker rm -f "$name" >/dev/null 2>&1 || true
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$name" -e POSTGRES_PASSWORD=postgres "$image" >/dev/null

for _ in $(seq 1 60); do
  if docker exec "$name" psql -d postgres -U postgres -tAc 'select 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 3

# The image ships an empty storage schema owned by supabase_admin, so the stub is loaded as that role.
docker exec -i "$name" psql -d postgres -U supabase_admin -v ON_ERROR_STOP=1 -q < "$root/supabase/tests/finance/storage-stub.sql"
psql_in < "$root/supabase/tests/finance/fixture.sql"
psql_in < "$root/supabase/migrations/0091_finance_v2.sql"
psql_in < "$root/supabase/migrations/0092_finance_v2_legacy.sql"
psql_in < "$root/supabase/migrations/0093_finance_v2_seed.sql"
psql_in < "$root/supabase/migrations/0094_finance_partners.sql"
psql_in < "$root/supabase/migrations/0095_finance_import_and_flags.sql"
# Idempotency: a second run of the legacy migration, the seed and the partner split must change nothing.
psql_in < "$root/supabase/migrations/0092_finance_v2_legacy.sql"
psql_in < "$root/supabase/migrations/0093_finance_v2_seed.sql"
psql_in < "$root/supabase/migrations/0094_finance_partners.sql"
psql_in < "$root/supabase/migrations/0095_finance_import_and_flags.sql"

output="$(psql_in < "$root/supabase/tests/finance/finance.safety.sql" 2>&1)" || { echo "$output" | grep -E 'ok:|FAILED|ERROR|DETAIL|CONTEXT'; exit 1; }
echo "$output" | grep -E 'ok:|passed' | sed 's/^NOTICE:  //'

psql_in < "$root/scripts/seed-finance-dev.sql"
echo "ok: scripts/seed-finance-dev.sql loads cleanly"
