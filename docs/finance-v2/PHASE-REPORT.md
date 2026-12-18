# Finance v2: what shipped, how to check it, what's left (2026-12-16)

The brief is [BRIEF.md](BRIEF.md); the binding contract (schema, decisions D1–D17, domain
contracts, MCP tools) is [PLAN.md](PLAN.md); connecting Claude is [MCP.md](MCP.md).

## What shipped

- **`/finance`**, a new internal finance manager for the `fin_members` (Parsa and Majed). Everyone
  else gets a 404 and never sees the nav item. The old `/management/finance` and its tables are
  untouched.
- **Database (0091–0093, applied to prod 2026-12-16).** 18 `fin_*` tables with RLS on every one and
  no DELETE policy anywhere. Posted rows are immutable: a reversal is a new opposite row, and void
  is terminal. An append-only audit log. A 25% tax-reserve trigger on posted income. TCMB FX rates.
  The legacy data was migrated and verified month by month: 9 of 9 transactions and 6 recurring
  items, 0 mismatches.
- **Money is never a float.** It is held as integer minor units, rates are numeric(18,6) carried as
  strings, and there is one rounding function (`roundDiv`, half away from zero) mirrored in SQL.
- **Screens.**
  - Overview: available to spend, owed to us, this month, runway, what needs you, next 30 days and
    forecasts.
  - Transactions: list with filters, new, detail, CSV import, and receipts.
  - Money in: invoices, clients, projects, pipeline.
  - Money out: expenses and subscriptions, plus a "To confirm" inbox.
  - Reports: P&L, cash flow, AR aging, project profit, partner statement, tax reserve, accountant
    CSV. Plus partners and settings.
- **Receipts.** PDFs, photos and screenshots, several per transaction, in the private `finance`
  bucket. They can be added on the new-transaction form (pick, drag in, or Ctrl+V a screenshot)
  and on the detail page.
- **MCP server at `/api/mcp`** so Claude can read and write the books. It uses a bearer API key
  (`kfin_…`, stored as a sha256 hash, compared in constant time, membership re-checked on every
  call, never accepted in a URL). Writes go through the same service code as the UI.
- **Daily TCMB cron** at `/api/cron/finance` (weekdays 13:30 UTC, `CRON_SECRET` bearer).
- **Also in this change:**
  - The PWA no longer zooms: `touch-action: pan-x pan-y` and a 16px input floor on touch.
  - The sidebar Team panel is collapsible and folded by default.
  - Comms, Marketing and Messages are hidden from the sidebar, the phone tabs and the section
    switcher. The code is kept: see `HIDDEN_NAV` in `src/lib/nav-groups.ts`.

## Design pass (Apple design + Insta UI, checked by screenshot at 1440px and 390px)

- Ten equal tabs became five areas: Overview · Transactions · Money in · Money out · Reports. Each
  area's own screens sit in a quiet pill row underneath. Settings is a gear, and there is one "New"
  menu.
- **Overview.** One hero figure, with the three supporting figures smaller (one row on a phone).
  The "Needs you" chips only show when something is actually waiting.
- **Transactions.**
  - The eight filter controls are behind one "Filters" button, and active filters show as removable
    chips.
  - On a phone the date moves into the meta line, so descriptions get the width.
- **Expenses.**
  - Stopped subscriptions fold behind "Show N stopped".
  - The recurring table has column headings.
  - Date boxes only appear for a Custom range.
  - The duplicate "Pending confirmations" bar and the zero "To verify" tile are gone.
- **Invoices.** With no invoices there is one empty state with one action, not six zeros. The
  list now comes before the analysis panels.
- **Forecast table.** Expected cash leads; worst and best are quieter. A phone shows three
  columns, not six.
- **Small fixes.** New transactions default to TRY, not the EUR legacy ledger. Small icon buttons
  have about 44px invisible hit areas.

## Checks run (all green at commit time)

- `tsc --noEmit`: clean.
- `eslint .`: 0 errors. The only 4 warnings are in `.github/modernize/` and aren't ours.
- `vitest run`: 28 files and 387 tests. Run it from `C:\…` with a capital C, or vitest fails to load
  its config.
- `bash scripts/test-finance-db.sh`: 96 checks against a throwaway Postgres, covering RLS, the
  absence of delete policies, immutability, reversal, the reserve trigger and the legacy
  verification.
- `next build`: green.
- Smoke tests:
  - `/api/mcp` returns 401 with no key or a bogus key.
  - The cron returns 401 without the secret, and with it the run stored 22 TCMB rates.
  - `/finance` signed out returns 307.

## Manual test steps (on prod after deploy)

1. Sign in as Parsa and open **Finance**. Check that the hero figure matches the TRY ledger
   (10.524 ₺ today).
2. Go to **Transactions**, then **New**. Record a 1 ₺ money-out, attach a PDF and paste a
   screenshot, and save. You should land on the transaction with both files listed. Then reverse
   it.
3. On **Money out**, check that the five active subscriptions show and "Show 5 stopped" reveals the
   rest.
4. Go to **Settings → API keys** and create a key, then connect Claude using [MCP.md](MCP.md). Ask
   it for "finance overview".
5. On the phone PWA, pinch and double-tap: nothing zooms. Focusing an input doesn't zoom either.

## Needs doing outside the code

- **Vercel env:** set `CRON_SECRET` (any long random string) and make sure
  `SUPABASE_SERVICE_ROLE_KEY` is set for Production. The cron and MCP need them.
- **MCP.md** uses a placeholder domain. Use the real production URL when adding the connector.
- **OAuth for MCP** is deferred (PLAN D16). claude.ai custom connectors accept the bearer header
  today.

## Addendum, 2026-12-16 (migration 0094, applied to prod)

- **Partners.**
  - Shares: Parsa 30%, Majed 30%, Saeed 10%, Kemal 10%, each linked to their Kagu OS user. The
    company keeps the remaining 20%.
  - Shares are each partner's cut of the *whole* profit and are editable in Reports → Partners.
  - The database refuses active shares totalling more than 100%.
  - Allocation writes one entry per partner and shows the company's part
    (`allocateWithRetained`: partner parts plus the company's part sum exactly to the profit).
- **Finance access is unchanged.** `fin_members` is still Parsa and Majed only. Saeed and Kemal
  have partner balances but no access, and 0094 asserts this.
- **No corrections to existing records.** 0094 restored the migrated recurring rules to exactly
  what 0092 copied: a note had been appended to "Company fee" by hand, and it is now removed. The
  DB suite checks this (99 checks). Corrections from here on go through the MCP connector, which
  is audited.
  - One judgement call, flagged: the four *seed* rules from 0093 (new rows from the brief, not
    legacy records) stay deactivated because they duplicate legacy rules.
- **Management is hidden.**
  - `/management/finance` was added to `HIDDEN_NAV`. Hidden sections also lose their dashboard
    tile (`HIDDEN_SECTIONS`).
  - Contracts moved to **Finance → Money in → Contracts** (`/finance/contracts`). The old
    `/management/contracts/*` URLs redirect there.
  - The old ledger page still opens by URL, and all its data stays in the database.

## Known gaps and open questions

- The kur farkı list dates a payment by when its allocation was entered, not the payment's own
  date. This is fine for now, because payments are entered on the day they arrive.
- The legacy "Company fee" carries a "breakdown to confirm with the co-founder" note.
- On a fresh database, 0093 would seed recurring rules that duplicate the legacy ones. On prod the
  four duplicates were deactivated by hand. This only matters if the database is rebuilt.
- Still to decide: invoices in the client portal, and when to retire `/management/finance`.
