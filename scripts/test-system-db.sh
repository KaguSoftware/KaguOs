#!/usr/bin/env bash
# Runs the system checks safety tests against a LOCAL Supabase database that has
# every migration applied. Rolls back; writes nothing. Never touches a hosted
# project: it only talks to a local Docker container.
#
#   bash scripts/test-system-db.sh [container]      default: supabase_db_<project_id>
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
name="${1:-$(docker ps --format '{{.Names}}' | grep -m1 '^supabase_db_kagu' || true)}"
[ -n "$name" ] || { echo "No local Supabase database is running (supabase start)."; exit 1; }
output="$(docker exec -i "$name" psql -d postgres -U postgres -v ON_ERROR_STOP=1 -qAt \
  < "$root/supabase/tests/system/system.safety.sql" 2>&1)" || { echo "$output" | grep -E 'ok:|FAILED|ERROR|DETAIL|CONTEXT'; exit 1; }
echo "$output" | grep -E 'ok:|passed' | sed 's/^NOTICE:  //'
