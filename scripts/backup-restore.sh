#!/usr/bin/env bash
# Restores a backup written by scripts/backup-dump.sh into a NEW, EMPTY Supabase
# database. Refuses one that already has tables of its own.
#
#   DB_URL=<the new database> BACKUP_PASSPHRASE=... bash scripts/backup-restore.sh <file.tar.gz.gpg>
#
# Uploaded files (contracts, screenshots) are not in a backup, only the rows that
# list them.
set -euo pipefail

file="${1:?usage: backup-restore.sh <file.tar.gz.gpg>}"
: "${DB_URL:?}" "${BACKUP_PASSPHRASE:?}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export PGOPTIONS="-c client_min_messages=warning" # "does not exist, skipping" is not news
sql() { psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

tables="$(sql -At -c "select count(*) from pg_tables where schemaname = 'public'")"
[ "$tables" = 0 ] || { echo "This database already has $tables tables. Restore into a new, empty project."; exit 1; }

gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 -d "$file" 3<<< "$BACKUP_PASSPHRASE" \
  | tar -xz -C "$work" --strip-components=1

# Roles come first and may complain about ones Supabase manages itself.
psql "$DB_URL" -X -q -f "$work/roles.sql" || true
# A new Supabase project hands every new table and function to signed-out visitors
# by default. Take that back first, or the restored copy is more open than the
# original; schema.sql then sets each permission, and the defaults, as they were.
cat > "$work/closed.sql" <<'SQL'
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
SQL
# One transaction: a restore that fails leaves the database as empty as it was.
# Triggers stay off, so the rows land exactly as they were saved.
sql --single-transaction -o /dev/null \
  -f "$work/closed.sql" -f "$work/schema.sql" \
  -c "set session_replication_role = replica" -f "$work/data.sql" \
  -c "set session_replication_role = origin" -f "$work/extras.sql"
echo "ok: restored $(basename "$file")"
