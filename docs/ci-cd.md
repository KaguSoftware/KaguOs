# CI/CD

One pipeline, [`pipeline.yml`](../.github/workflows/pipeline.yml), runs on every push. It needs no
secrets and never touches the hosted database.

| Job | What it proves | Run it yourself |
|---|---|---|
| Types, Lint, Tests | The code is sound | `npm run typecheck`, `npm run lint`, `npm test` |
| Data guards | No read forgets to separate demo data, or clients from members | `npm run check:demo`, `npm run check:principals` |
| App builds and starts | The production build boots and its public pages open | `npm run build`, then `bash scripts/smoke.sh <url>` |
| Database | Every migration applies to an empty database, and all safety tests pass | `npm run test:db` (needs Docker) |
| Mobile types | The phone app compiles | `cd mobile && npx tsc --noEmit` |
| Workflow files | The pipeline itself is valid | |
| **Ready to ship** | Everything above passed | |
| **Live** (main only) | Production runs this commit, reaches its database and answers | `bash scripts/smoke.sh <site> <commit>` |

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

[`db-backup.yml`](../.github/workflows/db-backup.yml) is separate and runs nightly. Without its
secrets it skips and still shows green, so check for the "DB backup skipped" notice on a run.
