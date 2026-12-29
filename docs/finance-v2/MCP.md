# KaguOS Finance MCP connector

Lets Claude (claude.ai, Claude Desktop, Claude Code) read and write KaguOS Finance
over the Model Context Protocol. Streamable HTTP, bearer API key.

## Endpoint

```
https://kagu-os.vercel.app/api/mcp
```

Production (Vercel project `kagu-os`). Without a key it answers 401 with a
`WWW-Authenticate` header pointing at
`https://kagu-os.vercel.app/.well-known/oauth-protected-resource`. Local dev:
`http://localhost:3000/api/mcp`.

## 1. Create an API key in KaguOS

1. Sign in as a finance member (only the people in `fin_members` see Finance).
2. Open **Admin > API** (`/admin/api`). Keys also open the rest of the platform: see [docs/api/README.md](../api/README.md).
3. Name it (for example "Claude"), pick scopes, create. The key (`kagu_...`; older ones start with `kfin_` and keep working) is shown
   **once**. Copy it now; only its SHA-256 is stored.
   - `finance:read`: all read tools.
   - `finance:write`: the write tools (they still preview unless `confirm=true`).
4. Revoke from the same page at any time. A revoked key stops working immediately.

## 2. Add it in Claude

Customize > Connectors > **Add custom connector** > paste the URL above > at the
sign-in step choose **API key** (options are OAuth, API key, No sign-in; Claude usually
detects it, but if it suggests OAuth, switch to API key) > paste the key > save.
Claude Code: `claude mcp add --transport http kaguos-finance https://kagu-os.vercel.app/api/mcp --header "Authorization: Bearer kfin_..."`.

Never put the key in the URL. The server only reads the `Authorization` header.

## 3. Tools

Units: amounts are **minor units** (kuruş/cents, 12345 = 123.45). Dates are `YYYY-MM-DD`.
Every result is a one-line summary plus compact JSON; each amount comes back in its
original currency and as TRY, with `..._formatted` strings next to the raw minor units.

Read (`finance:read`, `readOnlyHint: true`):

| Tool | What it does |
|---|---|
| `finance_overview` | Bank balances, tax reserve, undeclared KDV, available cash, receivables/overdue, this month's in/out/profit, burn, runway, next 30 days, reminders |
| `list_transactions` | Filtered, paged ledger (posted / pending / void) |
| `search_finance` | Free text across transactions, invoices, clients, projects, deals |
| `receivables_aging` | Buckets current / 1-30 / 31-60 / 61-90 / 90+, per client, DSO |
| `list_invoices` | Invoices with paid, outstanding, overdue, kur farkı |
| `project_profitability` | Per project / client: invoiced, paid, costs, margin, hourly rate |
| `cash_forecast` | Months ahead, best / expected / worst |
| `upcoming_recurring` | Rule occurrences due in the next N days + pending confirmations |
| `partner_balances` | Capital, draws, allocations, balance per partner |
| `project_payouts` | Per person and project: share, earned, paid out, still owed |
| `client_payments_owed` | Unpaid payments on the clients' schedules, totals per currency. Not invoices |
| `list_deals` | Pipeline |
| `pnl_report`, `cashflow_report` | Month range reports |
| `get_fx_rate` | TCMB ForexBuying a document dated X would use (never stores) |
| `finance_reference_data` | Account / category / client / project ids and settings (call before writing) |

Write (`finance:write`, `readOnlyHint: false`; all take `confirm`, default **false**):

| Tool | Notes |
|---|---|
| `record_transaction` | in / out / transfer; FX from TCMB unless overridden with a reason; KDV split |
| `record_invoice` | Auto number `KG-YYYY-NNNN`, official e-Fatura number optional, links milestones |
| `record_invoice_payment` | Allocations, kur farkı per allocation, invoice and milestone status. Project and KDV rate come from the invoice when left out |
| `confirm_recurring_item` | Pending recurring row to posted, optionally new amount / date |
| `create_deal`, `update_deal_stage` | Won deals convert to a project + milestones |
| `add_recurring_rule` | Rules create PENDING rows; a person confirms them |
| `update_recurring_rule` | Changes a rule from now on: only the fields given, plus a required reason (added to the rule's notes, dated). History and existing pending rows untouched |
| `end_recurring_rule` | Sets an end date (reason required). Never deletes; marks the rule inactive when no occurrence is left, and reports pending rows dated after the end |
| `reverse_transaction` | `destructiveHint: true`. Adds an opposite entry; deletes nothing. A client payment also comes off its invoice, which counts as unpaid again |
| `resolve_review_flag` | Closes a review flag with a required note (audited). The flagged record is never touched |

`list_review_flags` (read) lists records flagged for a second look: partner loans or
reimbursements logged as expenses, and possible double counts. Fix the record with the
tools above, then resolve the flag saying what was done.

**Write safety.** `confirm=false` returns a PREVIEW of the exact row(s) and saves nothing.
`confirm=true` writes, stamps `source='mcp'` and the key owner as actor, and returns the ids.
A transaction can be reversed once; a reversal cannot be reversed. Nothing is ever deleted.

## 4. Test locally

```bash
npm run dev                      # needs SUPABASE_SERVICE_ROLE_KEY in .env.local
npx @modelcontextprotocol/inspector
```

In the Inspector choose transport **Streamable HTTP**, URL `http://localhost:3000/api/mcp`,
add header `Authorization: Bearer kfin_...`, connect, List Tools. Without a valid key
the endpoint answers `401`. The automated tests (`src/lib/fin/__tests__/mcp.test.ts`)
run the same handler in-process with a fake database.

## 5. Environment variables

| Var | Used by |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | `/api/mcp` and the cron (server only) |
| `NEXT_PUBLIC_SUPABASE_URL` | both |
| `CRON_SECRET` | `/api/cron/finance`. Vercel sends it as `Authorization: Bearer ...` |

`vercel.json` schedules `/api/cron/finance` at `30 13 * * 1-5` UTC (after TCMB's ~15:30
Istanbul bulletin). It stores the day's rates and materialises due recurring items as
pending rows. It answers 200 with a status JSON even if TCMB is down or the finance
tables are not migrated yet.

## 6. Security model (PLAN D8)

- The project signs JWTs with ES256, so the server cannot mint a user JWT to run queries
  under RLS. The MCP route therefore uses the **service-role client**, confined to
  `src/lib/fin/mcp`, `src/lib/fin/service`, `src/lib/fin/api-keys.ts` and the cron.
- Compensating controls: the key resolves to a user; **membership in `fin_members` is
  re-checked on every call** (and at key verification); scopes are enforced per tool;
  every write goes through one service that stamps `created_by/updated_by/source`, and the
  audit trigger records them; keys are stored as SHA-256 only, shown once, revocable.
- Rate limit: 120 requests/min per key, in memory per instance (best effort on Fluid Compute).
- Keys, hashes and payloads are never logged. Tool errors return a generic message.

## 7. OAuth (v2) design note

Not built. Tools only see a resolved principal (`{userId, keyId, scopes}` in
`ctx.http.authInfo`), so OAuth only replaces `verifyKey` in `createFinanceMcpHandler`:
validate a Supabase-issued access token, map `sub` to `userId`, map OAuth scopes to
`finance:*`. It needs the Supabase OAuth server enabled in the dashboard, a consent page,
Dynamic Client Registration or a Client ID Metadata Document, and a
`/.well-known/oauth-protected-resource` route via `protectedResourceHandler`, then the
`/api/mcp` entry in `proxy.ts` stays as is. Each partner would then connect with their own login.
