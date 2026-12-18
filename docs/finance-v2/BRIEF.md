# KaguOS Finance v2 + MCP connector: build brief for Claude Code

You are working in the KaguOS repository (Next.js on Vercel, Supabase Postgres, Supabase Auth, repo on GitHub). KaguOS is the internal operations system of KaguSoftware, a 4-person software agency in Istanbul (legal form: şahıs şirketi, sole proprietorship). Your job is to (1) overhaul the finance section into a proper internal finance manager and (2) add a remote MCP server endpoint so Claude (claude.ai) can read and write finance data as a custom connector.

Read this whole brief before doing anything. Then follow the "How to work" section exactly.

---

## 0. Ground rules (non-negotiable)

1. **Money is never a float.** Store amounts as `bigint` minor units (kuruş / cents) plus a 3-letter currency code. Exchange rates as `numeric(18,6)`. All arithmetic in integer minor units; round only at display or at conversion, with a single documented rounding function (half-up), tested.
2. **Never delete financial records.** Corrections are made by a reversing entry (`reverses_id`) and/or `status = 'void'`. Every insert/update on finance tables is written to an audit log by a database trigger (who, when, old row, new row, source: `ui` | `mcp` | `import` | `recurring` | `migration`).
3. **Finance is private to two people.** Only Parsa and his co-founder can see or touch anything finance-related: UI routes, API routes, MCP endpoint and database rows. Enforce it in the database with Supabase RLS (a `fin_members` table of allowed `auth.users` ids), not only in the UI. Everyone else in KaguOS must not even see the finance nav item.
4. **KaguOS is internal management accounting, not the official books.** Official invoices are issued as e-Fatura / e-Arşiv through GİB or a provider (e.g. Paraşüt), and the mali müşavir keeps the legal books. KaguOS records the official invoice number, tracks everything around it, and exports clean data for the accountant. Do not try to generate legal e-invoices.
5. **Do not touch production data or the production database** without explicit approval. Develop against a local Supabase instance or a Supabase branch. All schema changes are SQL migrations in the repo.
6. **Do not delete or break the existing finance feature** until the new one is verified. Migrate its data non-destructively and keep the old tables until Parsa confirms.

---

## 1. How to work

1. **Explore first.** Map the repo: framework version, App Router vs Pages, Supabase client setup, auth/session handling, existing finance tables, components and charts (there is a basic income/expense feature with one-time and recurring items and a bar chart). Summarise what exists.
2. **Write `docs/finance-v2/PLAN.md`** covering: current state, proposed schema (tables, columns, RLS), migration plan for existing data, MCP tool list, phases, risks, and open questions. **Stop and wait for Parsa's approval** before writing migrations or code.
3. Work on a branch `feat/finance-v2`. Small commits per step. Run typecheck, lint and tests before every commit.
4. Deliver in the phases in section 6. At the end of each phase: run all tests, write a short `docs/finance-v2/PHASE-N-REPORT.md` (what was built, how to test it by hand, known gaps) and stop for review.
5. When something in this brief conflicts with how the codebase already does things (naming, folder layout, UI kit), follow the codebase and note the deviation in PLAN.md.
6. Ask before adding heavy dependencies. Preferred: `mcp-handler` (Vercel's MCP adapter for Next.js), `zod`, `@modelcontextprotocol/sdk`, a lightweight XML parser for TCMB rates, the charting library already in the repo.

---

## 2. Domain rules to implement

### Currencies and exchange rates (Turkish practice)
- Base/reporting currency: **TRY**. Transactions can be in **TRY, USD or EUR** (make the list configurable).
- Store for every non-TRY item: original amount + currency, the rate used, the rate's date and source, and the TRY equivalent.
- Default rate: **TCMB döviz alış (ForexBuying) rate on the document date.** If that date is a weekend or holiday, use the previous business day's published rate. Allow manual override with a reason (e.g. a rate agreed in the contract).
- Fetch TCMB rates from the official XML (`https://www.tcmb.gov.tr/kurlar/today.xml` and the dated archive `https://www.tcmb.gov.tr/kurlar/YYYYMM/DDMMYYYY.xml`), cache them in `fin_fx_rates`, and make the fetch idempotent. Add a daily Vercel cron to pull today's rates. Handle TCMB being down gracefully (use the last cached rate and flag it).
- **Kur farkı (exchange-rate difference):** when a foreign-currency invoice is paid on a different date from the invoice date, compute the TRY difference between the invoice-date rate and the payment-date rate. Show it on the invoice and in a "Kur farkı to invoice" list so the accountant can issue the difference invoice. Do not auto-issue anything.

### KDV (VAT) and tax reserve
- Each income/expense line can carry a KDV rate (default 20%, configurable) and a KDV amount. Store net, KDV and gross explicitly.
- **Tax reserve:** a setting (percentage, default 25%, editable) applied to every incoming payment, which moves that share into a virtual "tax reserve" bucket. Show "Available cash = bank balances − tax reserve − KDV collected but not yet declared". Label this clearly as an estimate, not tax advice.
- Reminders (configurable dates, off by default): monthly KDV declaration, quarterly geçici vergi, annual income tax. These are reminders only.

### Fixed costs to seed (Parsa will edit these)
Create these as recurring expenses during setup:
- Şahıs şirketi running costs (accountant, Bağ-Kur, etc.): **17,000 TRY / month**. Leave a note on it saying the breakdown needs to be confirmed with the co-founder.
- Claude subscription: **120 USD / month**
- Vercel: **20 USD / month**
- Apple Developer Program: **650 TRY / year**. Flag this one as "amount to verify".

---

## 3. Data model (proposal; refine in PLAN.md)

Prefix all new tables with `fin_`. Every table: `id uuid pk`, `created_at`, `created_by`, `updated_at`. RLS on every table, policy = `auth.uid() in (select user_id from fin_members)`.

- `fin_members`: user_id, role (`owner`). Seeded with Parsa and the co-founder.
- `fin_settings`: single row: base currency, enabled currencies, default KDV rate, tax-reserve %, reminder settings, fiscal year start.
- `fin_accounts`: where money sits (bank accounts, cash, payment providers such as Stripe/iyzico, card), with currency and opening balance plus date.
- `fin_categories`: income and expense categories, hierarchical (e.g. Expenses → Software & tools → Claude). Seed a sensible agency default set: Client projects, Retainers, Software & tools, Hosting & infrastructure, AI credits (e.g. Higgsfield), Ads spend, Contractors, Company running costs, Taxes, Bank fees, Partner draws (not an expense; see partners).
- `fin_counterparties`: clients and vendors (name, type, tax id optional, email, default currency, notes). Link to any existing KaguOS clients table instead of duplicating, if one exists.
- `fin_projects`: link to existing KaguOS projects if they exist; otherwise create. Fields: client, contract value + currency, start/end, status, billing model (`fixed` | `milestone` | `retainer` | `hourly`).
- `fin_milestones`: project, name, amount, currency, due date, status (`planned` | `invoiced` | `paid`).
- `fin_invoices`: internal number, official e-Fatura/e-Arşiv number (nullable until issued), client, project, issue date, due date, currency, net, KDV, gross, rate at issue, TRY gross, status (`draft` | `sent` | `partially_paid` | `paid` | `overdue` | `void`), notes, attachment.
- `fin_invoice_payments`: allocation of a transaction to an invoice (supports partial payments and multiple invoices per payment), and the kur farkı computed per allocation.
- `fin_transactions`: the single ledger of real money movements. date, direction (`in` | `out` | `transfer`), account, counter-account for transfers, amount_minor, currency, fx_rate, fx_rate_date, fx_source, amount_try_minor, category, counterparty, project, net/KDV split, description, attachment path (Supabase Storage, private bucket), status (`posted` | `void`), reverses_id, source, recurring_rule_id.
- `fin_recurring_rules`: description, amount, currency, interval (monthly / yearly / custom), next date, end date, category, account, auto-post vs "remind me to confirm" (default: create as **pending** for one-click confirmation, never silently post).
- `fin_deals`: sales pipeline: client, title, amount, currency, probability %, expected close date, expected payment schedule, stage (`lead` | `proposal` | `negotiation` | `won` | `lost`). Won deals convert to a project + milestones.
- `fin_partners` + `fin_partner_ledger`: the internal partner arrangement (a şahıs şirketi has one legal owner, so this is an internal agreement, label it so). Track capital put in, draws taken out, profit-share % per partner, profit allocations per period, and the running balance owed to/by each partner.
- `fin_tax_reserve_ledger`: reserve movements (auto from income, manual releases when tax is paid).
- `fin_fx_rates`: date, currency, forex_buying, forex_selling, source, fetched_at. Unique (date, currency).
- `fin_audit_log`: table, row id, action, old jsonb, new jsonb, actor, source, at. Written by trigger.
- `fin_api_keys`: for MCP. user_id, name, key_hash (SHA-256; the plain key is shown once at creation), scopes (`finance:read`, `finance:write`), created_at, last_used_at, revoked_at.

Migration of existing data: map the current income/expense/recurring rows into `fin_transactions` / `fin_recurring_rules` with `source = 'migration'`. Produce a verification report: row counts and per-month totals before vs after must match exactly.

---

## 4. Features and screens

1. **Overview dashboard:** available cash (after tax reserve), total bank balances, receivables due, overdue receivables, this month's income / expenses / profit, runway in months (available cash ÷ average monthly burn over the last 3 months), the next 30 days of expected money in and out.
   - Charts: keep the existing bar chart (monthly in vs out), add a cash-balance line over time, a stacked bar of expenses by category, and a 3-month forecast.
2. **Transactions:** fast entry form (keyboard-friendly), filters (date, account, category, client, project, currency, status), CSV import from bank statements with a column-mapping step and duplicate detection, attachments, reverse/void action.
3. **Invoices & receivables:** list with status chips. **AR aging buckets: current, 1–30, 31–60, 61–90, 90+ days overdue.** DSO (days sales outstanding) for the last 90 days. Record a payment against invoices. Kur farkı column.
4. **Clients & projects:** per client and per project: contract value, invoiced, paid, outstanding, direct costs, **margin and margin %**. Optional hours field per project to show effective hourly rate.
5. **Expenses & subscriptions:** recurring list with next charge date and yearly cost, a "pending confirmation" inbox for recurring items, cost by category and by project.
6. **Pipeline & forecast:** deals board; 3-month cash forecast = known recurring expenses + unpaid invoices by due date + (open deals × probability) by expected date. Show best / expected / worst case.
7. **Partners:** balances per partner, contributions, draws, profit allocation for a chosen period, with a one-click "allocate profit for period" that writes ledger entries.
8. **Reports:** monthly P&L (by category), cash-flow statement (in/out by category, per month), AR aging, project profitability, partner statement. Export each as CSV, plus an "accountant export" (transactions with net/KDV/gross, TRY equivalents, rates, official invoice numbers) for a chosen month.
9. **Settings:** currencies, KDV default, tax-reserve %, reminders, members (read-only list), **API keys** (create, name, scopes, revoke, last used).

UI language: English. Number formatting: Turkish locale for TRY (`1.234,56 ₺`), standard for USD/EUR. Dates: `DD.MM.YYYY` in the UI.

---

## 5. MCP connector (remote server for claude.ai)

- Endpoint: `app/api/mcp/[transport]/route.ts` (or the path `mcp-handler` documents) using **Streamable HTTP**, deployed on the existing Vercel app, e.g. `https://kagu-os.vercel.app/api/mcp`.
- **Auth v1 = API key.** Claude's custom connectors support sending a static API key/bearer token on every request. Verify `Authorization: Bearer <key>` against `fin_api_keys` (hash compare, not revoked), resolve the owning user, enforce scopes, update `last_used_at`. Wrap with `mcp-handler`'s `withMcpAuth`. Reject everything else with 401. Rate-limit per key. Never log keys or full financial payloads.
- Server-side data access: use a server-only Supabase client and enforce the same rules RLS enforces (the key's user must be in `fin_members`). Prefer running queries as that user (signed JWT or a security-definer function that checks membership) over a blanket service-role bypass. Document the choice.
- **Auth v2 (later phase): OAuth** via Supabase Auth so each partner connects with their own login. Claude's connector OAuth needs either Dynamic Client Registration (a `registration_endpoint`) or Client ID Metadata Document support. Design v1 so this can be added without changing the tools.
- Every tool needs: a clear `title`, a precise description (inputs, units, currency behaviour), zod-validated input, and annotations **`readOnlyHint: true`** for reads or **`destructiveHint`** set correctly for writes. Return compact JSON plus a one-line human summary. Amounts in outputs: include both the original currency and TRY.
- **Write safety:** every write tool takes `confirm: boolean` (default `false`). With `false` it returns a preview of exactly what would be written and changes nothing; with `true` it writes and returns the created record ids. Writes are tagged `source = 'mcp'` in the audit log.

**Read tools**
- `finance_overview`: period → cash, available cash, receivables, overdue, income/expense/profit, runway
- `list_transactions`: filters, pagination
- `search_finance`: free text across transactions, invoices, clients, projects, deals
- `receivables_aging`: buckets + per-client detail, DSO
- `list_invoices`: status/client/date filters
- `project_profitability`: per project/client margins
- `cash_forecast`: months ahead, scenario
- `upcoming_recurring`: next N days
- `partner_balances`
- `list_deals`
- `pnl_report` / `cashflow_report`: month range
- `get_fx_rate`: date + currency → TCMB rate used

**Write tools**
- `record_transaction`
- `record_invoice` (incl. official e-Arşiv number)
- `record_invoice_payment` (allocation + kur farkı)
- `confirm_recurring_item`
- `create_deal` / `update_deal_stage`
- `add_recurring_rule`
- `reverse_transaction` (destructiveHint: true; creates a reversing entry, never deletes)

Also include a `docs/finance-v2/MCP.md` with: endpoint URL, how to create an API key in KaguOS, how to add it in Claude (Customize → Connectors → Add custom connector → paste the URL → choose API key → paste the key), the tool list, and how to test locally with the MCP Inspector (`npx @modelcontextprotocol/inspector`).

---

## 6. Phases

**Phase 1: Foundation + connector**
fin_members/RLS, settings, accounts, categories, counterparties, transactions (multi-currency, TCMB rates + cron), recurring rules with a pending-confirmation inbox, audit log, migration of existing data with verification report, seeding the fixed costs in section 2, overview dashboard v1 (existing bar chart kept), API keys + MCP endpoint with all read tools and `record_transaction` / `reverse_transaction` / `confirm_recurring_item`.

**Phase 2: Revenue side**
Projects, milestones, invoices, payments/allocations, kur farkı, AR aging + DSO, project profitability, expenses & subscriptions screen, remaining MCP write tools.

**Phase 3: Planning & reporting**
Deals pipeline, cash forecast with scenarios, partners ledger, tax reserve, reminders, P&L / cash-flow / accountant exports, extra charts, OAuth for the MCP connector.

---

## 7. Testing (required, not optional)

- Unit tests (use the repo's test runner, or add Vitest) for: minor-unit arithmetic and rounding, FX conversion incl. weekend/holiday fallback, kur farkı, KDV split, tax-reserve maths, aging buckets, DSO, margin, runway, forecast, partner allocation, reversal logic.
- Database tests: RLS. A non-member user gets zero rows from every `fin_` table and cannot insert.
- MCP integration tests using the MCP SDK client: auth (missing, wrong, revoked key → 401), each read tool on seed data, each write tool in preview mode (no writes) and confirm mode (writes + audit row).
- Migration test: totals before = after.
- Seed script with realistic fake data (USD and TRY clients, partial payments, an overdue invoice, recurring costs) for local development.

---

## 8. Definition of done (per phase)

- All tests pass, typecheck and lint clean.
- Phase report written with manual test steps.
- No finance data is reachable by non-members (verified by test).
- For Phase 1: the MCP endpoint works in the MCP Inspector with a real API key against the preview deployment, and `docs/finance-v2/MCP.md` lets Parsa add it to Claude in under 5 minutes.

Start with step 1 of "How to work": explore the repo and write PLAN.md. Do not write migrations or code before PLAN.md is approved.
