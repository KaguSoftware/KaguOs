#!/usr/bin/env bash
# Proves a backup can be restored: fills a local database with sample rows, backs
# it up with the nightly job's own script, restores that into a second, empty
# database, and compares the two row by row and rule by rule.
# Local Docker only. ⚠️ Adds sample rows, so give it a throwaway database.
#
#   bash scripts/test-backup-restore.sh <container>     run by scripts/test-database.sh
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
source="${1:?usage: test-backup-restore.sh <container of a throwaway database>}"
tests="$root/supabase/tests/backup"
work="$(mktemp -d)"
export SUPABASE="$root/node_modules/.bin/supabase"
export BACKUP_PASSPHRASE='only a test $ "passphrase"'
trap '"$SUPABASE" --workdir "$work" stop --no-backup >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

mkdir "$work/supabase"
sed -e 's/^project_id = .*/project_id = "kaguos-restore"/' -e 's/^port = 54322/port = 24622/' \
  -e 's/^shadow_port = .*/shadow_port = 24620/' "$root/supabase/config.toml" > "$work/supabase/config.toml"

url() { echo "postgresql://postgres:postgres@127.0.0.1:$(docker port "$1" 5432/tcp | head -1 | sed 's/.*://')/postgres"; }
from="$(url "$source")"
psql "$from" -X -q -v ON_ERROR_STOP=1 --single-transaction -f "$tests/sample.sql"

"$SUPABASE" --workdir "$work" db start > "$work/start.log" 2>&1 & starting=$!
DB_URL="$from" bash "$root/scripts/backup-dump.sh" kaguos "$work/backup.gpg" > "$work/dump.log" 2>&1 \
  || { cat "$work/dump.log"; exit 1; }
wait "$starting" || { cat "$work/start.log"; exit 1; }
to="$(url supabase_db_kaguos-restore)"

# The file is really encrypted: the wrong passphrase gets nothing.
if DB_URL="$to" BACKUP_PASSPHRASE=wrong bash "$root/scripts/backup-restore.sh" "$work/backup.gpg" > "$work/wrong.log" 2>&1; then
  echo "FAILED: a backup opened with the wrong passphrase"; exit 1
fi
DB_URL="$to" bash "$root/scripts/backup-restore.sh" "$work/backup.gpg"

psql "$from" -X -qAt -v ON_ERROR_STOP=1 -f "$tests/fingerprint.sql" > "$work/before.txt"
psql "$to" -X -qAt -v ON_ERROR_STOP=1 -f "$tests/fingerprint.sql" > "$work/after.txt"
grep -q '^rows public.messages|1|' "$work/before.txt" && grep -q '^password works|' "$work/before.txt" \
  || { echo "FAILED: the sample rows are missing, so this proved nothing"; exit 1; }
if ! diff "$work/before.txt" "$work/after.txt" > "$work/diff.txt"; then
  head -40 "$work/diff.txt" | cut -c1-300
  echo "FAILED: the restored database is not the same ($(grep -c '^[<>]' "$work/diff.txt") lines differ)"; exit 1
fi
echo "ok: a restored backup matches the original on all $(wc -l < "$work/before.txt" | tr -d ' ') points compared"

# Refuses a database that is already in use.
if DB_URL="$to" bash "$root/scripts/backup-restore.sh" "$work/backup.gpg" > "$work/again.log" 2>&1; then
  echo "FAILED: restored over a database that already had tables"; exit 1
fi
echo "ok: a restore refuses a database that already has tables"
