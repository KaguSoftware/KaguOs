# CI/CD

One pipeline, [`pipeline.yml`](../.github/workflows/pipeline.yml), runs on every push. It needs no
secrets and never touches the hosted database.

| Job | What it proves | Run it yourself |
|---|---|---|
| Types, Lint, Tests | The code is sound | `npm run typecheck`, `npm run lint`, `npm test` |
| Data guards | No read forgets to separate demo data, or clients from members | `npm run check:demo`, `npm run check:principals` |
| App builds and starts | The production build boots and its public pages open | `npm run build`, then `bash scripts/smoke.sh <url>` |
| Database | Every migration applies to an empty database, all safety tests pass, and a backup restores | `npm run test:db` (needs Docker) |
| Mobile types | The phone app compiles | `cd mobile && npx tsc --noEmit` |
| Workflow files | The pipeline itself is valid | |
| **Ready to ship** | Everything above passed | |
| **Live** (main only) | Production runs this commit, reaches its database and answers | `bash scripts/smoke.sh <site> <commit>` |
| Tell KaguOS (main only) | Nothing. It passes the result on, see Failure alerts | |

## Deploying

Vercel builds every push, and deploys `main` to production. On its own it does not wait for the
pipeline. To make it wait, open the Vercel project's **Settings > Build and Deployment >
Deployment Checks**, choose **Add Checks > GitHub**, and select **Ready to ship**. A commit that fails
then never reaches the production address. **Force Promote** on a deployment skips the wait.

Select only **Ready to ship**, never **Live**: Live waits for the deployment, so each would wait for the other.

If production moves to another address, set the repository variable `PRODUCTION_URL`.

## Migrations

The pipeline does not apply migrations. It proves they work and puts a warning on the run when a push
adds one. Apply it to production **before** the code reaches `main` (see the README).

## When something is red

- **Ready to ship**: open the failed job; the command in the table reproduces it.
- **Live, "never switched"**: the Vercel build failed or is held back. Look at the deployment on Vercel.
- **Live, "database check"**: the app is up but can't read the database. Check Supabase first.
- **Bad release**: use Instant Rollback on Vercel, then fix forward on `main`.

## Backups

Regular backups are moving to a separate maintenance setup, every two weeks. As of 2027-01-02 it has
not made its first copy yet, so **neither database is backed up** until it confirms one.
[`db-backup.yml`](../.github/workflows/db-backup.yml) makes an extra one when started by hand: both
databases, encrypted, to Cloudflare R2. It needs the secrets listed at the top of the file, and fails
without them. What follows is about files it makes.

To restore, create a new, empty Supabase project, download the file from R2, then:

```bash
DB_URL='<the new project, session pooler>' BACKUP_PASSPHRASE='<from the password manager>' \
  bash scripts/backup-restore.sh kaguos-<time>.tar.gz.gpg
```

It refuses a database that already has tables, and undoes itself if anything goes wrong. A backup has
people, passwords, rows, access rules and scheduled jobs. It does **not** have uploaded files, only the
rows that list them, or the settings made in the Supabase dashboard.

`npm run test:db` proves this on every push: it backs up a filled local database, restores it into an
empty one, and compares the two row by row and rule by rule. It found that `supabase db dump` alone
is not enough: it leaves out the file access rules and the trigger that gives a new login a profile, its
data can't be loaded without skipping two storage tables, and a new Supabase project gives signed-out
visitors rights that the original had taken away. The two scripts handle all of that.

## Failure alerts

Admins get a notification, a push and an email when one of these breaks, and a note when it works
again. Something still broken is said again after a week. The current state is at **Admin > System**.

| Check | Who reports it |
|---|---|
| Deploys | The last job of `pipeline.yml`, on main, through `scripts/report-check.sh` |
| Emails | Every batch the app sends (`reportEmails`) |
| Exchange rates and recurring items | `/api/cron/finance` |
| Weekly digest, daily check | `/api/cron/daily` |

A job that never starts can't report, so `/api/cron/daily` also raises anything that has been silent for
too long, and a report from GitHub does the same in case the daily job is the one that stopped.

The two `/api/cron` jobs need `CRON_SECRET` in Vercel's **Production** variables, and a new deployment
after it changes. Without it Vercel's calls are turned away: the check says so, and so does a warning on
the Live job.

The pipeline needs no secret for this: GitHub signs a token for each run, and `/api/system/report`
accepts only ones from this repository's main branch. If the whole site is down it can't pass an alert
on; GitHub still emails whoever pushed.

To watch something new: add it to `CHECKS` in `src/lib/system/names.ts` and call `reportCheck`.
