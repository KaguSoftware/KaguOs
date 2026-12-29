#!/usr/bin/env bash
# Writes one encrypted backup of a Supabase database. Reads only.
# Used by .github/workflows/db-backup.yml; scripts/test-backup-restore.sh proves
# that what this writes can be restored by scripts/backup-restore.sh.
#
#   DB_URL=... BACKUP_PASSPHRASE=... bash scripts/backup-dump.sh <name> <out.tar.gz.gpg>
#
# Needs the supabase CLI (or $SUPABASE), Docker, psql and gpg.
set -euo pipefail

name="${1:?usage: backup-dump.sh <name> <out.tar.gz.gpg>}"
out="${2:?usage: backup-dump.sh <name> <out.tar.gz.gpg>}"
: "${DB_URL:?}" "${BACKUP_PASSPHRASE:?}"
supabase="${SUPABASE:-supabase}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT # the plaintext never outlives this script
dir="$work/$name"
mkdir "$dir"

"$supabase" db dump --db-url "$DB_URL" --role-only -f "$dir/roles.sql"
"$supabase" db dump --db-url "$DB_URL" -f "$dir/schema.sql"
# Two storage tables only Supabase may write to. We don't use them, and leaving
# them in stops the whole restore.
"$supabase" db dump --db-url "$DB_URL" --data-only --use-copy \
  -x storage.buckets_vectors -x storage.vector_indexes -f "$dir/data.sql"

# `supabase db dump` leaves out everything attached to Supabase's own tables:
# who may open which file, the trigger that gives a new login its profile, and
# the scheduled jobs. Without these a restored KaguOS loses its files.
psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 > "$dir/extras.sql" <<'SQL'
select set_config('search_path', '', false) \g /dev/null
-- so every name below is written out in full
select format('drop policy if exists %I on %I.%I;', polname, n.nspname, c.relname) || E'\n' ||
       format('create policy %I on %I.%I as %s for %s to %s%s%s;', polname, n.nspname, c.relname,
         case when polpermissive then 'permissive' else 'restrictive' end,
         case polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update' when 'd' then 'delete' else 'all' end,
         case when polroles = '{0}' then 'public'
              else (select string_agg(quote_ident(rolname), ', ') from pg_roles where oid = any (polroles)) end,
         coalesce(' using (' || pg_get_expr(polqual, polrelid) || ')', ''),
         coalesce(' with check (' || pg_get_expr(polwithcheck, polrelid) || ')', ''))
  from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('auth', 'storage', 'realtime') order by n.nspname, c.relname, polname;

-- Only triggers that call our own functions; the rest come with Supabase.
select format('drop trigger if exists %I on %I.%I;', tgname, n.nspname, c.relname) || E'\n' || pg_get_triggerdef(t.oid) || ';'
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  join pg_proc f on f.oid = t.tgfoid join pg_namespace fn on fn.oid = f.pronamespace
 where not t.tgisinternal and n.nspname in ('auth', 'storage') and fn.nspname not in ('auth', 'storage')
 order by n.nspname, c.relname, tgname;

select to_regclass('cron.job') is not null as has_cron \gset
\if :has_cron
select format('select cron.schedule(%L, %L, %L);', coalesce(jobname, 'job-' || jobid), schedule, command)
  from cron.job where active order by jobid;
\endif
SQL

check_size() { # file min_bytes: an empty dump must fail here, not be kept as a backup
  size=$(wc -c < "$dir/$1")
  echo "$1: $size bytes"
  [ "$size" -ge "$2" ] || { echo "::error title=Dump too small ($name)::$1 is $size bytes (< $2). Refusing to keep it."; exit 1; }
}
check_size roles.sql 100
check_size schema.sql 1024
check_size data.sql 1024

tar -C "$work" -czf "$work/backup.tar.gz" "$name"
# The passphrase goes in on its own descriptor, never on the command line.
gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 \
  -o "$out" "$work/backup.tar.gz" 3<<< "$BACKUP_PASSPHRASE"
