#!/usr/bin/env bash
# Runs the assistant panel's database safety tests in a throwaway Postgres
# container (Supabase's own image, with pg_net). Never touches a hosted project.
#
# The full migration history doesn't replay from scratch, so the tests run
# against fixture.sql (the slice of Kagu OS the migration touches) plus the
# two assistant migrations.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
name="kagu-assistant-db-test"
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

psql_in < "$root/supabase/tests/assistant/fixture.sql"
psql_in < "$root/supabase/migrations/20261205122753_assistant_schema.sql"
psql_in < "$root/supabase/migrations/20261206084520_assistant_panel.sql"

output="$(psql_in < "$root/supabase/tests/assistant/assistant_panel.safety.sql" 2>&1)" || { echo "$output" | grep -E 'ok:|FAILED|ERROR'; exit 1; }
echo "$output" | grep -E 'ok:|passed' | sed 's/^NOTICE:  //'
