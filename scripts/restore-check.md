# Restore check: prove the backup actually works

A backup you have never restored is only a hope. Do this once after the first
backup run, and again every few months. Nothing here touches production: you
restore into a throw-away LOCAL Supabase on your own computer.

You need: Docker Desktop (running), the Supabase CLI, `psql`, `gpg`, and the AWS
CLI (`aws`). You also need the R2 values and the `BACKUP_PASSPHRASE` from the
password manager.

## 1. Download the newest backup from R2

```bash
export AWS_ACCESS_KEY_ID=...            # R2 access key id
export AWS_SECRET_ACCESS_KEY=...        # R2 secret key
export AWS_DEFAULT_REGION=auto          # R2 has no regions; "auto" is required
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required   # avoids an R2 header error
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
EP=https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com
BUCKET=<R2_BUCKET>

aws s3 ls "s3://$BUCKET/kaguos/" --recursive --endpoint-url "$EP"
```
- The `export` lines give the AWS CLI your R2 login for this terminal only.
- `aws s3 ls` lists every backup of the project (use `website/` for the website).

```bash
aws s3 cp "s3://$BUCKET/kaguos/2026-01-01/kaguos-20260101T000000Z.tar.gz.gpg" . --endpoint-url "$EP"
```
- Copies one backup file to the current folder (paste a real key from the list above).

## 2. Decrypt and unpack

```bash
gpg --output backup.tar.gz --decrypt kaguos-20260101T000000Z.tar.gz.gpg
```
- Asks for `BACKUP_PASSPHRASE` and writes the decrypted archive. A wrong passphrase fails here.

```bash
tar -xzf backup.tar.gz
```
- Unpacks a folder containing `roles.sql`, `schema.sql` and `data.sql`.

## 3. Start an empty local Supabase

```bash
supabase start
```
- Starts a local Postgres + Supabase in Docker (first run downloads images; be patient).
- It prints a `DB URL`, normally `postgresql://postgres:postgres@127.0.0.1:54322/postgres`. Use it below.

```bash
export DB="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
```
- Saves the URL in a variable so the next commands are short.

## 4. Restore in this order: roles, then schema, then data

```bash
cd kaguos-20260101T000000Z
psql "$DB" -v ON_ERROR_STOP=0 -f roles.sql
```
- Creates the database roles first (tables refer to them). Some "already exists" errors are normal.

```bash
psql "$DB" -f schema.sql
```
- Creates tables, functions, policies and indexes (empty).

```bash
(echo "SET session_replication_role = replica;"; cat data.sql) | psql "$DB"
```
- Loads the rows. `replica` mode switches off triggers and foreign-key checks for this load,
  so table order does not matter. Both commands run in one session, which is why they are piped together.

A few errors about Supabase-owned things (`supabase_admin`, extensions, `auth`/`storage`
objects that already exist locally) are expected. Errors saying a table of YOURS does not exist are not.

## 5. What success looks like

```bash
psql "$DB" -c "select relname, n_live_tup from pg_stat_user_tables order by n_live_tup desc limit 15;"
```
- Lists your biggest tables with estimated row counts. Run `psql "$DB" -c "ANALYZE;"` first if
  the numbers are all 0 (the estimates need a refresh after a bulk load).

```bash
psql "$DB" -c "select count(*) from auth.users;"
```
- Counts login accounts; compare with Supabase dashboard > Authentication > Users.

Success = the tables exist, the row counts are close to what production shows today
(the backup is from last night, so a small difference is fine), and `auth.users` is not empty.
Pick two or three tables you know well and compare their `select count(*)` against the live
dashboard.

Remember: the backup has the database only. Uploaded files (storage buckets) are not in it.

## 6. Clean up

```bash
supabase stop --no-backup
rm -rf kaguos-* backup.tar.gz *.gpg
```
- Stops local Supabase and deletes its data (`--no-backup`).
- Deletes the decrypted files from your computer. They contain real data, so do not leave them around.

Repeat steps 1-5 with `website/` instead of `kaguos/` to check the website backup.
