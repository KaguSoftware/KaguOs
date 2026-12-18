# KaguOS Finance v2 + MCP connector: plan

Status: **built in one pass** (Parsa asked for the whole brief, one commit, one push).
Migrations are **written and tested in a throwaway Postgres, NOT applied to production**
(brief rule 5). This file is the contract every part of the build was written against.

---

## 1. Current state (explored 2026-12-16)

- Next.js **16.5** App Router, React 19.2, Tailwind v4, recharts (lazy), zod 4, vitest 4.
  `src/proxy.ts` (not middleware) refreshes the session and 307s signed-out requests to `/login`.
- Supabase: one hosted project (`ibbfptujwtbfwdefllgz`, Tokyo). **`.env.local` points at prod.**
  There is no local Supabase, so DB tests use a throwaway `supabase/postgres` Docker container,
  the same way `npm run test:assistant-db` does.
- Access model: `profiles.is_admin` plus `section_memberships`, checked by `private.is_member()`.
  Admins pass every `is_member` check, which is why finance v2 does **not** reuse it.
- Existing finance, under `/management/finance` (section `management`):
  - `transactions`: `type` income|expense, `amount numeric(14,2)`, `currency` TRY|USD|EUR,
    `occurred_on`, free-text `client`, `project_id`, `notes`, `status` pending|paid (0055),
    `category` ('marketing' lens, 0069), `marketing_client_id`, `campaign_id`, `is_demo`.
  - `recurring_items`: `type`, `name`, `counterparty`, `amount`, `currency`, `cadence`
    monthly|yearly, `started_on`, `canceled_on`, `billing_day` (0081), `is_demo`.
  - `fx_rates`: one hand-typed rate per currency, no history.
  - It is shared: Marketing's Budget tab reads and writes `transactions` (category='marketing'),
    and the client portal has its own `project_invoices` / `project_milestones` (0074).
- Charts: `components/management/finance-charts(-lazy).tsx` (monthly in/out bar chart).
  Colours are validated: income `oklch(0.62 0.13 160)`, expense `oklch(0.55 0.16 25)`.

## 2. Decisions and deviations from the brief

| # | Decision | Why |
|---|---|---|
| D1 | v2 lives in new `fin_*` tables at a new top-level route **`/finance`**. Old `/management/finance` and its tables are untouched. | Rule 6 (don't break the old feature), and Marketing and the portal still depend on the old tables. |
| D2 | Access = `fin_members` only, via `private.is_fin_member()`. **Admins and showcase get nothing.** | Rule 3. `is_member()` lets every admin in, and showcase roams every section. |
| D3 | `fin_members` is seeded from the people holding an explicit `management` membership (2 people today). No emails are hard-coded. | The repo is on GitHub. **Parsa must confirm the seeded list** (see open questions). |
| D4 | Money is stored as `bigint` minor units. In TypeScript it is a `number` that must be a safe integer, asserted by every helper. Rates are `numeric(18,6)`, carried as strings in TS and multiplied with `BigInt`. Percentages are **basis points** (`int`, 2000 = 20%). | Rule 1, without float maths anywhere. JSON and zod handle numbers more easily than bigint, and 2^53 kuruş is far beyond anything this company will see. |
| D5 | Rounding: **half away from zero** (half-up on magnitudes), in one function, `roundDiv()` in `lib/fin/money.ts`. SQL uses the same rule in `private.fin_round_div()`. | Rule 1. |
| D6 | No deletes. No DELETE policy exists on any `fin_` table, a trigger also refuses deletes on the ledgers, and posted ledger rows are immutable except `status → void` and descriptive fields. | Rule 2. |
| D7 | Audit is a trigger on every `fin_` table. Actor = `auth.uid()` when present, otherwise the row's `updated_by`. Source = the row's `source` column. | MCP writes go through the service client, where `auth.uid()` is null, so the row has to carry who and how. |
| D8 | **MCP data access: service-role client, confined to `src/lib/fin/mcp/`**. Every request resolves key → `user_id`, re-checks `fin_members` on every call, and stamps `updated_by` / `source='mcp'` on every write. | The project signs JWTs with asymmetric ES256 keys, so we can't mint a user JWT server-side to run under RLS. Security-definer RPCs for ~20 tools would duplicate the whole data layer in SQL. The membership re-check plus the single write service gives the same guarantee, documented here. |
| D9 | MCP route is `src/app/api/mcp/route.ts` (mcp-handler 2.x has no `[transport]` segment). Public URL: `https://<host>/api/mcp`. | mcp-handler 2.x README. |
| D10 | Auth v1 = `Authorization: Bearer <key>`, verified with `withMcpAuth`. claude.ai custom connectors support a static bearer header ("Authorization: Bearer" option). Keys are **never** accepted in the URL. | Confirmed against claude.com/docs/connectors/building/authentication. |
| D11 | **OAuth (v2) is designed, not built.** Tools only ever see a resolved `{userId, scopes}` principal, so adding OAuth changes `verifyToken` and nothing else. | It needs Supabase OAuth-server config in the dashboard and a DCR endpoint, both prod-side changes that need Parsa. |
| D12 | TCMB XML is parsed by a ~40-line targeted parser (`lib/fin/tcmb.ts`), not a dependency. | The document is flat and fixed. A parser library adds weight for 7 fields. |
| D13 | Recurring rules **never post silently**. The daily cron materialises due occurrences as `status='pending'` transactions, and a person confirms them. `auto_post` exists but defaults to false and is not offered in the UI for v1. | Brief, section 3. |
| D14 | Tax reserve movements are written by a **DB trigger** whenever an `in` transaction becomes `posted` (and reversed when it is voided). | Guarantees the reserve can't drift from the ledger, whichever path wrote the row. |
| D15 | KDV "declared" state = `fin_settings.kdv_declared_through` (a date). KDV collected on posted income after that date counts as undeclared. | The simplest model that makes "available cash" computable. Declarations themselves stay with the accountant. |
| D16 | The new nav item **Finance** shows only for fin members. Its gate comes from one cached `fin_members` read in the app layout's existing wave. | Rule 3. A non-member doesn't even see the nav item. |
| D17 | The portal's `project_invoices` are **not** merged into `fin_invoices` in this pass. | They're client-facing and published deliberately. Merging is an open question. |

## 3. Schema (migration `0091_finance_v2.sql`)

Common columns on every business table (marked ★):
`id uuid pk default gen_random_uuid()`, `created_at timestamptz not null default now()`,
`created_by uuid null → profiles on delete set null`, `updated_at timestamptz not null default now()`,
`updated_by uuid null → profiles on delete set null`,
`source text not null default 'ui' check (source in ('ui','mcp','import','recurring','migration','system'))`.

Currency columns: `text check (currency ~ '^[A-Z]{3}$')`. The enabled list lives in settings, not in a CHECK.

| Table | Columns (beyond ★) |
|---|---|
| `fin_members` | `user_id uuid pk → auth.users on delete cascade`, `role text default 'owner' check in ('owner')`, `created_at`. **No ★.** |
| `fin_settings` ★ | `singleton boolean unique default true check (singleton)`, `base_currency text default 'TRY'`, `enabled_currencies text[] default '{TRY,USD,EUR}'`, `default_kdv_bp int default 2000`, `tax_reserve_bp int default 2500`, `fiscal_year_start_month smallint default 1`, `kdv_declared_through date`, `reminders jsonb default` `{"kdv":{"enabled":false,"day":26},"gecici":{"enabled":false,"day":17},"income_tax":{"enabled":false,"month":3,"day":31}}` |
| `fin_accounts` ★ | `name text not null`, `kind text check in ('bank','cash','provider','card','other')`, `currency text`, `opening_balance_minor bigint default 0`, `opening_date date`, `notes text`, `archived_at timestamptz` |
| `fin_categories` ★ | `name text not null`, `kind text check in ('income','expense','transfer','equity')`, `parent_id uuid → fin_categories`, `slug text unique`, `sort_order int default 0`, `archived_at` |
| `fin_counterparties` ★ | `name text not null`, `type text check in ('client','vendor','both')`, `tax_id text`, `email text`, `default_currency text`, `notes text`, `client_id uuid → public.clients on delete set null`, `archived_at` |
| `fin_projects` ★ | `name text not null`, `counterparty_id → fin_counterparties`, `project_id uuid → public.projects on delete set null`, `contract_value_minor bigint`, `currency text`, `start_date date`, `end_date date`, `status text check in ('active','paused','done','cancelled') default 'active'`, `billing_model text check in ('fixed','milestone','retainer','hourly') default 'fixed'`, `hours numeric(10,2)`, `notes`, `archived_at` |
| `fin_milestones` ★ | `fin_project_id not null → fin_projects`, `name`, `amount_minor bigint`, `currency`, `due_date date`, `status check in ('planned','invoiced','paid') default 'planned'`, `invoice_id → fin_invoices`, `sort_order int` |
| `fin_invoices` ★ | `internal_number text unique not null`, `official_number text` (e-Fatura/e-Arşiv, nullable), `counterparty_id → fin_counterparties`, `fin_project_id → fin_projects`, `issue_date date not null`, `due_date date`, `currency text not null`, `net_minor bigint not null`, `kdv_bp int not null`, `kdv_minor bigint not null`, `gross_minor bigint not null` (CHECK `gross = net + kdv`), `fx_rate numeric(18,6)`, `fx_rate_date date`, `fx_source text`, `gross_try_minor bigint`, `status check in ('draft','sent','partially_paid','paid','overdue','void') default 'draft'`, `notes`, `attachment_path text`, `reverses_id → fin_invoices` |
| `fin_transactions` ★ | `occurred_on date not null`, `direction check in ('in','out','transfer')`, `account_id → fin_accounts`, `counter_account_id → fin_accounts` (transfers only, CHECK), `amount_minor bigint not null check > 0`, `currency text not null`, `fx_rate numeric(18,6)`, `fx_rate_date date`, `fx_source text check in ('identity','tcmb','tcmb_stale','manual','legacy_manual','missing')`, `fx_override_reason text` (required when `fx_source='manual'`), `amount_try_minor bigint` (null only when `fx_source='missing'`), `category_id → fin_categories`, `counterparty_id`, `fin_project_id`, `net_minor bigint`, `kdv_bp int`, `kdv_minor bigint`, `description text`, `attachment_path text`, `status check in ('pending','posted','void') default 'posted'`, `reverses_id uuid unique → fin_transactions`, `recurring_rule_id → fin_recurring_rules`, `recurring_due_on date`, `import_hash text`, `legacy_transaction_id uuid unique` |
| `fin_invoice_payments` ★ | `invoice_id not null`, `transaction_id not null`, `amount_minor bigint > 0` (invoice currency), `invoice_fx_rate numeric(18,6)`, `payment_fx_rate numeric(18,6)`, `kur_farki_try_minor bigint` (signed: + = gain), `status check in ('active','void') default 'active'` |
| `fin_recurring_rules` ★ | `description text not null`, `direction check in ('in','out')`, `amount_minor bigint > 0`, `currency`, `interval check in ('monthly','yearly','custom')`, `interval_months int default 1 check > 0` (custom = every N months), `anchor_day smallint check 1..31`, `next_date date not null`, `end_date date`, `category_id`, `account_id`, `counterparty_id`, `fin_project_id`, `kdv_bp int`, `auto_post boolean default false`, `active boolean default true`, `notes text`, `needs_verification boolean default false`, `legacy_recurring_item_id uuid unique` |
| `fin_deals` ★ | `counterparty_id`, `title not null`, `amount_minor bigint`, `currency`, `probability int 0..100`, `expected_close_date date`, `payment_schedule jsonb default '[]'` (`[{date, amount_minor}]`), `stage check in ('lead','proposal','negotiation','won','lost') default 'lead'`, `fin_project_id` (set on conversion), `notes` |
| `fin_partners` ★ | `name not null`, `profile_id → profiles`, `profit_share_bp int 0..10000`, `active boolean default true`, `notes` |
| `fin_partner_ledger` ★ | `partner_id not null`, `entry_date date not null`, `kind check in ('capital_in','draw','profit_allocation','adjustment')`, `amount_minor bigint not null` (**signed TRY; + = company owes partner more**), `period_start date`, `period_end date`, `transaction_id`, `note`, `status check in ('posted','void') default 'posted'`, `reverses_id unique` |
| `fin_tax_reserve_ledger` ★ | `entry_date date not null`, `kind check in ('auto_income','auto_reversal','release','manual')`, `amount_minor bigint not null` (**signed TRY; + = into reserve**), `transaction_id → fin_transactions`, `note`, `status`, `reverses_id unique` |
| `fin_fx_rates` | `id`, `rate_date date`, `currency`, `forex_buying numeric(18,6)`, `forex_selling numeric(18,6)`, `source text default 'tcmb'`, `fetched_at timestamptz default now()`, unique `(rate_date, currency)`. `rate_date` = the TCMB bulletin date. |
| `fin_audit_log` | `id bigint identity pk`, `table_name`, `row_id uuid`, `action check in ('insert','update','delete')`, `old jsonb`, `new jsonb`, `actor uuid`, `source text`, `at timestamptz default now()`. Read-only to members, written only by the trigger. |
| `fin_api_keys` | `id`, `user_id → auth.users`, `name`, `key_prefix text` (first 12 chars, for display), `key_hash text unique` (SHA-256 hex), `scopes text[]` ⊆ `{finance:read, finance:write}`, `created_at`, `last_used_at`, `revoked_at`. |

Functions and triggers (all in schema `private`, `security definer`, `search_path=''`):
- `is_fin_member()`.
- `fin_round_div(num numeric, den numeric) returns bigint`: half away from zero.
- `fin_stamp()` BEFORE INSERT/UPDATE: sets `updated_at`. If `auth.uid()` is not null, forces `updated_by` (and on insert, `created_by`) to it. Else `created_by := coalesce(new.created_by, new.updated_by)`.
- `fin_audit()` AFTER INSERT/UPDATE/DELETE on every ★ table and on `fin_api_keys`. `key_hash` is stripped from the logged JSON.
- `fin_guard_immutable()` BEFORE UPDATE on `fin_transactions`: void is terminal. Once posted, only `status→void`, `description`, `category_id`, `counterparty_id`, `fin_project_id`, `attachment_path` and the stamp columns may change. A pending row is freely editable. The same pattern is applied to partner and tax-reserve ledgers.
- `fin_block_delete()` BEFORE DELETE on every `fin_` table.
- `fin_tax_reserve_sync()` AFTER INSERT/UPDATE on `fin_transactions`. When a `direction='in'` row with a non-equity, non-transfer category becomes posted, it inserts `auto_income = fin_round_div(amount_try_minor * tax_reserve_bp, 10000)`. When such a row goes posted→void, it inserts the negating `auto_reversal`.

RLS: enabled on every table. A member gets `select / insert / update` on business tables. `fin_members` and `fin_audit_log` are select-only. On `fin_api_keys`, a member can select all; insert and update are limited to `user_id = auth.uid()`. `fin_fx_rates` is select + insert + update for members. No delete anywhere. Explicit `grant select, insert, update` to `authenticated`, and `all` to `service_role`.
Storage: a private bucket `finance`, with object policies gated on `is_fin_member()`.

## 4. Migration of existing data (`0092_finance_v2_legacy.sql`)

- Three legacy accounts are created ("Legacy ledger TRY/USD/EUR"). Each real (`is_demo=false`) `transactions` row goes to the account matching its currency.
- `type` income→`in` and expense→`out`. `status` paid→`posted` and pending→`pending`. `amount_minor = round(amount*100)` (amounts are already 2dp, so this is exact).
- FX: TRY → `identity` with rate 1. USD/EUR → the current `fx_rates.rate_to_try` with `fx_source='legacy_manual'`, or `missing` if there is no rate. Legacy rows carry no historical rate, and the report says so.
- Category: `marketing` → "Marketing". Everything else → "Uncategorised income/expense".
- Free-text `client` → `fin_counterparties` (deduplicated case-insensitively on the trimmed name, typed by the directions it was used with). `project_id` → a `fin_projects` row per referenced project.
- `recurring_items` → `fin_recurring_rules` (canceled → `active=false`; `next_date` computed with the same "clamp to month end" rule as `nextBillingOn`).
- **Verification is inside the migration:** per month × currency × direction, both row count and amount sums must match exactly, or the migration raises and rolls back. The same comparison is exposed as `private.fin_legacy_verification()` for the report.
- Old tables are untouched. Re-running is a no-op (`legacy_*_id` unique).

`0093_finance_v2_seed.sql`: the settings row, the category tree, `fin_members`, two `fin_partners` (50/50 placeholder, flagged), and the fixed costs below. It is idempotent.
Fixed costs: Şahıs şirketi running costs 17,000 TRY/mo (note: breakdown to confirm with the co-founder) · Claude 120 USD/mo · Vercel 20 USD/mo · Apple Developer 650 TRY/yr (`needs_verification`).

## 5. Code layout and contracts

```
src/lib/fin/                    pure domain, no I/O, unit-tested (agent B)
  money.ts   fx.ts   tcmb.ts   kdv.ts   reserve.ts   aging.ts   metrics.ts
  forecast.ts   partners.ts   recurring.ts   csv.ts   format.ts   index.ts
src/lib/fin/types.ts            row types + enums (shared)
src/lib/fin/access.ts           requireFinance(), isFinanceMember(), blockIfNotFinance() (shared)
src/lib/fin/schemas.ts          zod input schemas, shared by UI actions + MCP (agent C)
src/lib/fin/service/*.ts        the ONLY write path for ledger writes (agent C)
src/lib/fin/queries.ts          read models used by MCP + reusable by pages (agent C)
src/lib/fin/api-keys.ts         generate / hash / verify (agent C)
src/lib/fin/mcp/*               tool registrations (agent C)
src/app/api/mcp/route.ts        MCP endpoint (agent C)
src/app/api/cron/finance/route.ts  daily TCMB + recurring materialisation (agent C)
src/app/(app)/finance/**        UI (agents D1–D3)
src/components/finance/**       UI components (agents D1–D3)
src/lib/fin/actions/*.ts        server actions (agents D1–D3, each owns its files)
supabase/migrations/0091–0093   (agent A)
supabase/tests/finance/*        DB tests (agent A)
```

Domain function contracts (agent B implements, everyone else imports them):

```ts
// money.ts — minor units are safe-integer numbers; rates are decimal strings.
assertMinor(n: number): number
roundDiv(num: bigint, den: bigint): bigint                    // half away from zero
parseMajor(input: string): number                             // "1.234,56" | "1234.56" | "1,234.56" → minor
applyBp(amountMinor: number, bp: number): number              // amount × bp / 10000, rounded
convertMinor(amountMinor: number, rate: string): number       // foreign → TRY minor
rateToMicro(rate: string): bigint                             // "34.1234" → 34123400n
sumMinor(values: number[]): number
// kdv.ts
fromNet(netMinor, kdvBp): { net; kdv; gross }
fromGross(grossMinor, kdvBp): { net; kdv; gross }             // net = round(gross×10000/(10000+bp)), kdv = gross−net
// fx.ts
isWeekend(date: string): boolean
previousDay(date: string): string
resolveRate(date: string, currency: string, cached: FxRateRow[], maxLookbackDays = 10):
  { rate: string; rateDate: string; source: 'identity'|'tcmb'|'tcmb_stale' } | null
kurFarki(amountMinor: number, invoiceRate: string, paymentRate: string): number   // TRY minor, signed
// tcmb.ts
tcmbUrl(date?: string): string            // today.xml or YYYYMM/DDMMYYYY.xml
parseTcmbXml(xml: string): { bulletinDate: string; rates: { currency; forexBuying: string|null; forexSelling: string|null; unit: number }[] }
// reserve.ts
reserveFor(amountTryMinor: number, bp: number): number
availableCash(i: { bankTryMinor; reserveTryMinor; undeclaredKdvTryMinor }): number
// aging.ts
type AgingBucket = 'current'|'d1_30'|'d31_60'|'d61_90'|'d90_plus'
agingBucket(dueDate: string | null, today: string): AgingBucket
buildAging(invoices: OpenInvoice[], today: string): { buckets: Record<AgingBucket, number>; byClient: … }
dso(i: { receivablesTryMinor; creditSalesTryMinor; days: number }): number | null
// metrics.ts
margin(revenueMinor, costMinor): { marginMinor; marginBp: number | null }
runwayMonths(availableMinor, monthlyBurns: number[]): number | null    // null when burn ≤ 0
effectiveHourly(revenueMinor, hours: number | null): number | null
// recurring.ts
nextOccurrence(rule: { interval; interval_months; anchor_day; next_date }, after: string): string
occurrencesBetween(rule, from: string, to: string): string[]
// forecast.ts
buildForecast(i: { today; months; startingCashMinor; recurring; openInvoices; deals }):
  { month: string; inMinor: Scenario; outMinor: Scenario; endCash: Scenario }[]   // Scenario = { best; expected; worst }
// partners.ts
allocateProfit(profitMinor: number, partners: { id; share_bp }[]): { id; amountMinor }[]   // largest remainder, sums exactly
partnerBalance(entries: { amount_minor; status }[]): number
// csv.ts
parseStatement(text: string): { headers: string[]; rows: string[][] }
mapStatementRows(rows, mapping): ParsedRow[]
importHash(r: { date; amountMinor; description; accountId }): string
// format.ts
formatMoney(minor: number, currency: string): string   // TRY "1.234,56 ₺", USD "$1,234.56", EUR "€1,234.56"
formatDateTR(date: string): string                     // DD.MM.YYYY
```

Write service contract (agent C, used by both server actions and MCP tools):

```ts
type Actor = { userId: string; source: 'ui'|'mcp'|'import'|'recurring'|'system' }
type WriteResult<T> = { ok: true; preview: true; plan: T } | { ok: true; preview: false; ids: string[]; record: T } | { ok: false; error: string }
recordTransaction(db, actor, input, { confirm })
reverseTransaction(db, actor, { transactionId, reason, date? }, { confirm })
confirmRecurringItem(db, actor, { transactionId, amountMinor?, occurredOn? }, { confirm })
recordInvoice(db, actor, input, { confirm })
recordInvoicePayment(db, actor, { transactionId | newTransaction, allocations: [{ invoiceId, amountMinor }] }, { confirm })
createDeal / updateDealStage / addRecurringRule (same shape)
materializeRecurring(db, actor, today)            // pending rows for due occurrences, idempotent per (rule, due date)
getOrFetchRate(db, date, currency)                // cache → TCMB archive → stale fallback
```
The UI calls these with the user's RLS client and `{ confirm: true }`. MCP calls them with the service client and the caller's `confirm`.

### 5a. Ledger semantics (everyone follows these)

- **Only `status='posted'` rows count** toward any balance, total or report. `pending` rows are the recurring inbox and expected money. `void` rows count for nothing.
- **Reversal** = a NEW posted row with the opposite direction (for a transfer: the accounts swapped), the same amount, currency, rate, TRY amount and category, plus `reverses_id = original.id`. Both rows stay posted and net to zero. A row may be reversed once (`reverses_id` is unique), and a reversal row cannot itself be reversed.
- **Void** is for pending rows and mistakes that never happened: `status → 'void'`.
- **Category sign in P&L:** income-kind category: `in` = +, `out` = −. Expense-kind: `out` = +, `in` = −. `transfer` and `equity` (partner draws/capital) never enter P&L, but do move cash.
- **Cash per account** = opening balance + posted `in` − posted `out`, ± transfers (out of `account_id`, into `counter_account_id`), in the **account's currency**. Rows whose currency differs from the account's are converted at their own row rate. **Bank balances (TRY)** = Σ account balances, each converted at the latest cached TCMB rate (identity for TRY).
- **Receivables** = Σ over invoices with status ∈ {sent, partially_paid, overdue} of (gross − active allocations), in invoice currency, with the TRY value taken at the invoice's `fx_rate`. **Overdue** = `due_date < today` and outstanding > 0, whatever the stored status says.
- **Burn** for runway = posted `out` (expense categories, no transfers/equity) per calendar month, averaged over the last 3 complete months.
- **Tax reserve trigger** also fires for a posted `out` row whose `reverses_id` points at an `in` row (an `auto_reversal`), so reversing income releases its reserve.

### 5b. Read models (pure, `src/lib/fin/`, agent B2). UI pages and MCP tools both use them.

```ts
// overview.ts
computeOverview(i: { today; settings: FinSettings; accounts: FinAccount[]; transactions: FinTransaction[];
  reserve: FinTaxReserveEntry[]; invoices: FinInvoice[]; payments: FinInvoicePayment[];
  recurring: FinRecurringRule[]; latestRates: Record<string, string> }): Overview
// Overview = { bankTryMinor; accounts: {id,name,currency,balanceMinor,balanceTryMinor}[]; reserveTryMinor;
//   undeclaredKdvTryMinor; availableCashTryMinor; receivablesTryMinor; overdueTryMinor;
//   thisMonth: {inTryMinor; outTryMinor; profitTryMinor}; avgBurnTryMinor; runwayMonths: number|null;
//   next30: { date; label; direction:'in'|'out'; amountMinor; currency; amountTryMinor; kind:'recurring'|'invoice' }[];
//   reminders: { key; label; due: string }[] }
// reports.ts
monthlyInOut(transactions, categories, months: string[] /* YYYY-MM */): { month; inTryMinor; outTryMinor }[]
cashBalanceSeries(i: { accounts; transactions; latestRates; months: string[] }): { month; balanceTryMinor }[]
expensesByCategory(transactions, categories, months: string[]): { month; byCategory: Record<string, number> }[]
pnlReport(transactions, categories, fromMonth, toMonth): { rows: { categoryId; name; kind; byMonth: Record<string,number>; total }[]; totals: { income; expense; profit; byMonth } }
cashflowReport(transactions, categories, accounts, fromMonth, toMonth): { months: { month; inByCategory; outByCategory; net }[] }
projectProfitability(i: { projects; counterparties; invoices; payments; transactions }): { projectId; name; client; currency; contractMinor; invoicedMinor; paidMinor; outstandingMinor; directCostTryMinor; revenueTryMinor; marginTryMinor; marginBp: number|null; hours; effectiveHourlyTryMinor: number|null }[]
clientProfitability(...same rows grouped by counterparty)
accountantExportRows(i: { month; transactions; categories; counterparties; invoices; payments }): Record<string, string>[]   // CSV-ready
toCsv(rows: Record<string, string>[]): string        // RFC 4180, UTF-8 BOM prefix, CRLF
```

### 5c. Zod schemas (`src/lib/fin/schemas.ts`, agent C). UI forms submit exactly these shapes.

`recordTransactionSchema`: `{ occurred_on, direction, account_id?, counter_account_id?, amount_minor, currency, fx_rate_override?, fx_override_reason?, category_id?, counterparty_id?, fin_project_id?, kdv_bp?, amount_includes_kdv? (default true), description?, attachment_path?, status? ('posted'|'pending', default posted), import_hash? }`
`reverseTransactionSchema`: `{ transaction_id, reason, occurred_on? }`
`confirmRecurringSchema`: `{ transaction_id, amount_minor?, occurred_on? }`
`recordInvoiceSchema`: `{ internal_number?, official_number?, counterparty_id?, fin_project_id?, issue_date, due_date?, currency, net_minor, kdv_bp?, fx_rate_override?, fx_override_reason?, status? ('draft'|'sent'), notes?, milestone_ids? }`
`recordInvoicePaymentSchema`: `{ transaction_id? , new_transaction?: recordTransactionSchema (direction forced 'in'), allocations: [{ invoice_id, amount_minor }] }`
`createDealSchema`: `{ counterparty_id?, counterparty_name?, title, amount_minor?, currency?, probability, expected_close_date?, payment_schedule?, stage?, notes? }`
`updateDealStageSchema`: `{ deal_id, stage, convert_to_project? (default true when stage='won') }`
`addRecurringRuleSchema`: `{ description, direction, amount_minor, currency, interval, interval_months?, anchor_day?, next_date, end_date?, category_id?, account_id?, counterparty_id?, fin_project_id?, kdv_bp?, notes? }`
Each has an exported `z.infer` type: `RecordTransactionInput`, `ReverseTransactionInput`, and so on.
Service barrel: `import { recordTransaction, … } from "@/lib/fin/service"`.

### 5d. Routes (UI)

| Route | Owner | Screen |
|---|---|---|
| `/finance` | D1 | Overview dashboard |
| `/finance/transactions` (+ `/new`, `/[id]`, `/import`) | D1 | Ledger, fast entry, CSV import, reverse/void |
| `/finance/inbox` | D1 | Pending recurring confirmations |
| `/finance/settings` (+ `/accounts`, `/categories`, `/api-keys`) | D1 | Settings, members, API keys |
| `/finance/invoices` (+ `/new`, `/[id]`) | D2 | Invoices, AR aging, DSO, payments, kur farkı |
| `/finance/clients` (+ `/[id]`) and `/finance/projects` (+ `/new`, `/[id]`) | D2 | Clients & projects profitability, milestones |
| `/finance/expenses` (+ `/recurring/new`, `/recurring/[id]`) | D2 | Expenses and subscriptions |
| `/finance/pipeline` (+ `/new`, `/[id]`) | D3 | Deals board + forecast scenarios |
| `/finance/partners` | D3 | Partner balances and allocation |
| `/finance/reports` (+ `/export` route handlers) | D3 | P&L, cash flow, AR aging, profitability, partner statement, accountant export |

## 6. MCP tools

Read (`readOnlyHint: true`): `finance_overview`, `list_transactions`, `search_finance`, `receivables_aging`, `list_invoices`, `project_profitability`, `cash_forecast`, `upcoming_recurring`, `partner_balances`, `list_deals`, `pnl_report`, `cashflow_report`, `get_fx_rate`.
Write (`readOnlyHint: false`, `confirm` defaults to false → preview): `record_transaction`, `record_invoice`, `record_invoice_payment`, `confirm_recurring_item`, `create_deal`, `update_deal_stage`, `add_recurring_rule`, `reverse_transaction` (`destructiveHint: true`). The other writes are additive, so they carry `destructiveHint: false`.
Every result is compact JSON plus a one-line summary, with amounts in the original currency and in TRY.
Rate limit: 120 requests/min per key, in memory per instance (best effort on Fluid Compute, documented).

## 7. Phases (all built in this pass)

1. Foundation + connector · 2. Revenue side · 3. Planning & reporting.
**Deferred:** MCP OAuth (D11). Reminder *delivery* is also deferred: reminders show on the overview, with no email or push.

## 8. Risks

- **Prod is the only database.** Nothing here is applied. Apply order: 0091 → 0092 → 0093 with `scripts/apply-migration.mjs`, then `migration repair --status applied`. 0092 aborts on any total mismatch.
- The service-role key in the MCP path bypasses RLS. Mitigations: the membership re-check on every call, one write service, the audit trigger, and no service client imported outside `lib/fin/mcp`, `lib/fin/service` and the cron.
- Legacy FX: old foreign-currency rows get today's manual rate, not their historical rate (flagged `legacy_manual`).

## 9. Open questions for Parsa

1. Confirm the `fin_members` seed (explicit `management` members). Is anyone missing, or is anyone there who shouldn't be?
2. The partner profit split is seeded as a 50/50 placeholder. What is the real split?
3. Should the portal's `project_invoices` become `fin_invoices` later, or stay separate?
4. Once v2 is verified, retire `/management/finance`? Marketing's budget would then need to move to `fin_transactions`.
5. MCP OAuth (v2): do you want it, now that the bearer key works with claude.ai?
