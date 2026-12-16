# Finance v2: Phase 1 report

Date: 16 Dec 2026. Covers the follow-up brief (sections A to E).
Production: https://kagu-os.vercel.app. Database migrations 0091 to 0095 are applied.

## Already done before this brief (skipped)

| Item | Where it was done |
| --- | --- |
| A1. Partners 30 / 30 / 10 / 10, company keeps 20%, shares editable | Migration 0094 (commit f5156b4). Said is the KaguOS user "Saeed". |
| A2. Said and Kemal can't use finance | Access was already members-only. This report re-checks it on production (below). |
| B1. Don't change existing records | Already followed. The one earlier slip, a note added to the "Company fee" rule, was undone in 0094. A test now guards this. |
| B3. Live TCMB exchange rates | Running since the first release (daily cron plus a lookup on demand). Stored TL values never change (below). |

## What this brief added

- **B2. Faster entry.**
  - The new-transaction form has "Add another after saving". After each save you get a fresh form that keeps the date, direction and account, so working through a backlog of receipts is quick.
  - CSV import is the main route (C).
- **B4 and B5. Review flags.** New table `fin_review_flags` (migration 0095). A flag never changes the record it points at. You see flags as follows:
  - a "To review" page at `/finance/review`
  - an item in the overview's "Needs you" list
  - an amber banner on each flagged record
  - two new connector tools, `list_review_flags` and `resolve_review_flag`
  
  Resolving a flag needs a note, and the note is kept in the audit log.
- **C. KaguOS CSV format.** See `IMPORT.md`. There is a downloadable template at `/finance-import-template.csv`.
- **E. Groundwork for Phase 3.** There is now a protected-resource metadata endpoint at `/.well-known/oauth-protected-resource`.

## B4 and B5: the five flagged records (nothing changed)

| Date | Record | Amount | Flag |
| --- | --- | --- | --- |
| 25 Aug 2026 | Parsa: "~15,000 for previous expenses…" | 20,000.00 TL out | Needs reclassification → partner ledger |
| 25 Aug 2026 | Majed: "borrowed, will be taken out of the final cut take." | 8,000.00 TL out | Needs reclassification → partner ledger |
| 25 Aug 2026 | Majed: "Business expenses" | 18,400.00 TL out | Needs reclassification → partner ledger |
| 26 Aug 2026 | "10156 insurance / 800 accountant / 2750 cards" | 13,706.00 TL out | Possible double count with "Company fee" |
| recurring | "Company fee", monthly | 17,000.00 TL | Possible double count with the 26 Aug payment |

The third row (Majed, 18,400 "Business expenses") wasn't in your examples. It was flagged by the same rule: money paid out to a partner and logged as an expense. If it really is a company expense, mark the flag reviewed with a note.

## D1. Migration totals before = after, per month

Output of `private.fin_legacy_verification()`, run read-only on production today. "legacy" is the old `transactions` table and "v2" is `fin_transactions`. Amounts are in kuruş.

```
month    cur  dir  legacy_count  legacy_minor  v2_count  v2_minor  ok
2026-07  TRY  in   1             600000        1         600000    true
2026-07  TRY  out  2             574500        2         574500    true
2026-08  TRY  in   1             7160000       1         7160000   true
2026-08  TRY  out  5             6133100       5         6133100   true
```

- **July 2026:** in 6,000.00 TL, out 5,745.00 TL.
- **August 2026:** in 71,600.00 TL, out 61,331.00 TL.
- **0 mismatches** across 9 transactions.
- The 6 recurring rules match their originals field by field.
- The database test suite runs this same check (105 checks, 0 failures).

Exchange rates (B3):
- All 9 migrated rows are TRY. Their stored TL amount equals the old TL amount in 9 of 9 rows.
- The old manual rates (USD 48.20 and EUR 55.90, set 3 Sep 2026) are untouched in the old `fx_rates` table.
- New entries use TCMB rates; 22 currencies are stored for 16 Dec 2026.
- No code path recalculates an existing row's TL value.

## D2. Non-members are locked out

**Production database test.** It ran as each user inside a transaction that was always rolled back, so nothing was written:

| User | Finance member | Rows visible (19 finance tables) | Inserts refused |
| --- | --- | --- | --- |
| Saeed (Said) | no | 0 | 19 of 19 (permission denied, 42501) |
| Kemal | no | 0 | 19 of 19 |
| Parsa (control) | yes | 162 | 3 of 19, by design: members list and audit log are read-only, and API keys must be your own |

**App layer:**
- **Nav item:** shown to finance members only.
- **Pages:** `/finance/*` checks membership and shows "not found" to everyone else.
- **Actions and API routes:** every server action checks membership. The export route returns "not found" to non-members. The daily rate job requires `CRON_SECRET`.
- **Connector:** `/api/mcp` only accepts a key whose owner is a finance member. It re-checks membership on every call, so removing someone cuts their keys off immediately. Said and Kemal can't create keys because they can't open Finance.

## D3. "Money and totals add up"

**Why the open task failed.** There are two open KaguOS tasks with this title (22 Nov 2026, filed by Saeed). They belong to the **Touch Padel** client project, not to KaguOS Finance:
- **OP.ADMIN.CATEGORIES.T02:** turning on a category's tax group doesn't change prices.
- **OP.ADMIN.HERO.T04:** featured discounts (20% on 5,000 IQD, 15% rounding on 3,250 IQD) don't show on the menu.

That app's code isn't in this repo, so it can't be fixed here. Those two tasks stay open for the Touch Padel work.

**KaguOS Finance's own version** of the check is `src/lib/fin/__tests__/totals.test.ts`, which passes (5 of 5). It checks that:
- monthly money in and out match totals worked out by hand from the rows
- pending and voided rows never count
- a reversal cancels its original
- transfers and partner draws are not income or expense
- foreign currency counts at its stored TL value
- expenses by category add up to the month's money out
- P&L rows add up to the totals, and profit = income − expenses, for every month and for the whole period
- amounts stay exact in kuruş over 1,000 small amounts, with no rounding drift

The legacy before = after check (D1) is in the database suite.

## D4. Connector address

```
https://kagu-os.vercel.app/api/mcp
```

## D5. How to connect Claude

**Create the key in KaguOS:**
1. Sign in at https://kagu-os.vercel.app and open **Finance**.
2. Click the **gear** (top right of Finance), then **API keys**.
3. Give it a name, e.g. "Claude". Tick "Also allow writes" if Claude should record things; every write still shows a preview first.
4. Click **Create key** and **Copy** it. It starts with `kfin_` and is shown only once.

**Add the connector in Claude:**
1. Go to **Customize → Connectors → Add custom connector**.
2. Name: `KaguOS`. URL: `https://kagu-os.vercel.app/api/mcp`.
3. Authentication: **API key** (sent as `Authorization: Bearer`). Paste the `kfin_…` key and save.
4. Test it in a chat: "What's our available cash?" should call `finance_overview`.

**If the claude.ai dialog only offers OAuth and has no API-key field**, the key still works in two places:
- Claude Code: `claude mcp add --transport http kaguos-finance https://kagu-os.vercel.app/api/mcp --header "Authorization: Bearer kfin_..."`
- Claude Desktop's config

Phase 3 OAuth (E) removes the need for a key.

**To revoke**, use the same page. The key stops working immediately.

## E. Plan for Phase 3 (nothing built yet)

- **OAuth through Supabase Auth.** Majed connects his own Claude with his own KaguOS login, with no shared key.
  - Claude registers itself through Dynamic Client Registration (DCR) or a Client ID Metadata Document (CIMD).
  - The access token's user must be in `fin_members`, the same check API keys get today.
- **The hook is ready.** `/.well-known/oauth-protected-resource` is live in this release, and the 401 from `/api/mcp` already points to it. Phase 3 adds the Supabase issuer to its `authorization_servers` list and teaches `verifyApiKey`'s caller to accept a Supabase access token as well as `kfin_` keys.
- **Install link** for Finance settings:
  ```
  https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=KaguOS&connectorUrl=https%3A%2F%2Fkagu-os.vercel.app%2Fapi%2Fmcp
  ```
- **Single company.** No multi-company support is built or planned. `fin_settings` is a single row, and nothing has a company id.
- **Nothing blocks Phase 3.** The connector reads the user from the verified credential in one place (`authInfo.extra.userId`), so a second credential type slots in without touching the tools.

## Checks before release

- Typecheck and lint: clean.
- Unit tests: 426 passed.
- Database suite: 105 passed, 0 failed.
- Production build: green.
- Phone screenshots checked: review page, flagged record, new-transaction form, import page.
