# KaguOs

The internal system of Kagu, a software studio in Istanbul. One login for the team's projects,
bugs, testing, learning, decisions and money, plus a separate portal for clients and a phone app.

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Supabase · Vercel

## What's in it

| Area | Route | What it does | Who sees it |
| --- | --- | --- | --- |
| Dashboard | `/` | Your tasks first, then the rest of your day | Everyone on the team |
| Agreed | `/agreed` | Meetings, decisions, votes, to-dos, project owners and goals | A fixed member list |
| Calendar | `/calendar` | A month of what you can already open | Everyone on the team |
| Work | `/work` | Projects and ideas | Work section |
| Debug | `/debug` | A task board per project; you claim your own tasks | Debug section |
| Testing | `/testing` | A living checklist per project; a failed case becomes a Debug task | Testing section |
| Learn | `/learn` | Sprints with goals, proofs and resources per person | Learn section |
| Finance | `/finance` | Invoices, transactions, payouts, pipeline, contracts, reports | A fixed member list |
| Video | `/video` | Frames Kagu Video, which runs on your own computer | Everyone on the team |
| Assistant | `/assistant` | A panel for a personal assistant that runs elsewhere | Admins |
| Urgent | `/urgent` | Send an urgent push to the assistant's owner | Team members who aren't admins |
| Admin | `/admin` | People, section access, API keys, imports | Admins |
| Client portal | `/portal` | A client's own progress, finance and input forms | Clients |

Comms (`/comms`), Marketing (`/marketing`), Messages (`/messages`) and the older ledger
(`/management/finance`) are hidden from the menus. Their code and data are still there, and a
direct link opens them. The list is `HIDDEN_NAV` in [`src/lib/nav-groups.ts`](src/lib/nav-groups.ts).

Access is decided in the database with row-level security. Admins can open every section, but the
member lists for Agreed and Finance are separate: being an admin does not add you to them.

There is also an [API](docs/api/README.md), over HTTP (`/api/v1`) and MCP (`/api/mcp`). A key acts
as the person who made it, under the same access rules.

## Run it locally

You need Node 22 and a Supabase project. Use a local or throwaway one for development, because the
app writes to whatever `.env.local` points at.

```bash
npm ci
cp .env.example .env.local   # fill in the three Supabase keys
npm run dev                  # http://localhost:3000
```

[`.env.example`](.env.example) explains every variable. Only the Supabase ones are required to
start. Email, the assistant, error reporting and the rest stay off until you set them.

### The database

The schema lives in `supabase/migrations`. For a local stack (needs Docker):

```bash
npx supabase start
```

**The history does not currently replay onto an empty database as is.** A few data migrations expect
rows that already exist in the real project. To get a fresh stack, work on a copy of `supabase/` and
add stub rows ahead of the migrations that fail.

Sign-up is closed. To create the first admin, change the email and name at the top of
`scripts/seed-admin.ts`, then run `npx tsx scripts/seed-admin.ts`. Everyone else is added from
`/admin`.

### Changing the schema in production

Apply the migration **before** deploying the code that needs it. Both scripts act on the production
project (its ref is written into them) and read `SUPABASE_ACCESS_TOKEN` from `.env.local`.

1. `node scripts/rehearse-migrations.mjs <file>.sql` tries it and saves nothing.
2. `node scripts/apply-migration.mjs supabase/migrations/<file>.sql` applies it.
3. `npx supabase migration repair --status applied <version>` records it in the history.

A new table stays closed to the API until it is added to `private.api_tables()`.

## Checks

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

Database safety tests run in Docker and never touch a hosted project:

| Command | Needs |
| --- | --- |
| `npm run test:finance-db` | Docker only |
| `npm run test:assistant-db` | Docker only |
| `bash scripts/test-agreed-db.sh` | A running local Supabase |
| `bash scripts/test-api-db.sh` | A running local Supabase |

## Deploying

Vercel builds and deploys the app, and runs one weekday cron for exchange rates and recurring
finance items ([`vercel.json`](vercel.json)). Automated checks are in
[`.github/workflows`](.github/workflows).

A [`Dockerfile`](Dockerfile) is ready for self-hosting. The plan for that move is in the
[runbook](docs/self-hosting-runbook.md), which has not been carried out yet. `GET /api/health`
answers 200 when the app can reach its database and 503 when it can't.

## Repository map

| Path | What's there |
| --- | --- |
| `src/app` | Pages and API routes |
| `src/components` | Screens, one folder per section |
| `src/lib` | Server actions, queries and pure rules |
| `supabase` | Migrations, local config and database tests |
| `scripts` | Migrations, seeding and test helpers |
| `mobile` | The iOS and Android app (Expo), a native shell around the site |
| `docs` | Design notes and guides |

## Read next

- [HANDOFF.md](HANDOFF.md): working rules and current status. Start here before changing code.
- [docs/architecture.md](docs/architecture.md): where code goes and the shape of a server action.
- [DESIGN.md](DESIGN.md): the design system.
- [PRODUCT.md](PRODUCT.md): who it is for and why.
- [docs/assistant-panel.md](docs/assistant-panel.md): how the assistant panel connects.
- [mobile/README.md](mobile/README.md): building and releasing the phone app.
