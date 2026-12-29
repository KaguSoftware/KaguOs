#!/usr/bin/env bash
# Rebuilds the whole database from supabase/migrations in a local container, then
# runs every database safety test. This is what proves a new migration applies.
# Local Docker only: it never touches a hosted project.
#
#   bash scripts/test-database.sh           needs Docker, psql, gpg and `npm ci`
#   bash scripts/test-database.sh --types   only rewrites src/lib/database.types.ts
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
cp -R "$root/supabase" "$work/supabase"
# Its own name and ports, so a local `supabase start` for this repo is left alone.
# The ports are below 32768: Linux lends the ones above to outgoing connections,
# so the usual 54322 is sometimes already taken.
sed -i.bak -e 's/^project_id = .*/project_id = "kaguos-ci"/' -e 's/^port = 54322/port = 24322/' \
  -e 's/^shadow_port = .*/shadow_port = 24320/' "$work/supabase/config.toml"
container="supabase_db_kaguos-ci"
supabase() { "$root/node_modules/.bin/supabase" --workdir "$work" "$@"; }
trap 'supabase stop --no-backup >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

# Two old migrations fill in rows for a project and an account that exist on
# production. An empty database needs stand-ins for them first.
cat > "$work/supabase/migrations/00745_ci_project.sql" <<'SQL'
insert into public.projects (id, name, status)
values ('37024fb4-0852-4fe3-a9f8-3835f4ee4666', 'Stand-in project', 'active');
SQL
cat > "$work/supabase/migrations/20261206084519_ci_account.sql" <<'SQL'
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000000', '3083a007-dfd5-40f0-b260-6f3d1f93eb01',
        'authenticated', 'authenticated', 'stand-in@test.local', '{}'::jsonb);
SQL

if [ "${1:-}" = "--types" ]; then
  supabase db start
  node "$root/scripts/database-types.mjs" "$work" "$container"
  exit
fi

# These two bring their own throwaway containers, so they run alongside.
bash "$root/scripts/test-assistant-db.sh" > "$work/assistant.log" 2>&1 & assistant=$!
bash "$root/scripts/test-finance-db.sh" > "$work/finance.log" 2>&1 & finance=$!

supabase db start
echo "ok: all $(ls "$root"/supabase/migrations/*.sql | wc -l | tr -d ' ') migrations apply to an empty database"
node "$root/scripts/database-types.mjs" "$work" "$container" --check
bash "$root/scripts/test-agreed-db.sh" "$container"
bash "$root/scripts/test-api-db.sh" "$container"
bash "$root/scripts/test-system-db.sh" "$container"
# Last: unlike the tests above, it leaves its sample rows behind.
bash "$root/scripts/test-backup-restore.sh" "$container"

failed=0
wait "$assistant" || failed=1
wait "$finance" || failed=1
cat "$work/assistant.log" "$work/finance.log"
exit "$failed"
