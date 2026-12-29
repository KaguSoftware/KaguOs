import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { isMember } from "../api-keys";
import { formatMoney } from "../format";
import {
  getAgingData,
  getCashflow,
  getClientPaymentsOwed,
  getForecastData,
  getFxRateFor,
  getOverviewData,
  getPartnerBalances,
  getPnl,
  getProjectPayouts,
  getProjectProfitabilityData,
  getSettings,
  getUpcomingRecurring,
  listDeals,
  listInvoices,
  listTransactions,
  searchFinance,
  fetchAll,
} from "../queries";
import {
  addRecurringRuleSchema,
  confirmRecurringSchema,
  createDealSchema,
  currencyCode,
  dateString,
  recordInvoiceSchema,
  recordTransactionSchema,
  reverseTransactionSchema,
  updateDealStageSchema,
  updateRecurringRuleSchema,
  endRecurringRuleSchema,
  uuid,
} from "../schemas";
import {
  addRecurringRule,
  confirmRecurringItem,
  createDeal,
  endRecurringRule,
  recordInvoice,
  recordInvoicePayment,
  recordTransaction,
  reverseTransaction,
  updateDealStage,
  updateRecurringRule,
  type Actor,
  type FinDb,
  type RuleChangePlan,
  type WriteResult,
} from "../service";
import type { ApiScope, FinAccount, FinCategory, FinCounterparty, FinProject } from "../types";
import { errorOut, toResult, type ToolOut } from "./format";
import { RateLimiter } from "./limiter";
import { todayInIstanbul } from "@/lib/dates";

export type Principal = { userId: string; keyId: string; scopes: ApiScope[] };

export type ToolDeps = {
  /** The data client. Injected so tests never need a real database. */
  getDb: () => FinDb;
  limiter?: RateLimiter;
  today?: () => string;
};

type Ctx = { db: FinDb; actor: Actor; today: string };

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM, e.g. 2026-12.");
const confirm = z
  .boolean()
  .default(false)
  .describe("false (default) = PREVIEW only, nothing is saved. true = actually write. Always preview first and show the user what will be saved.");

const READ_ANN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE_ANN = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

const UNITS =
  "Money is in MINOR units: kuruş for TRY, cents for USD/EUR (12345 = 123.45). Dates are YYYY-MM-DD. Each amount comes back in its original currency and as TRY.";
const WRITE_NOTE =
  "Takes confirm (default false): with false it returns a PREVIEW of exactly what would be written and saves nothing; call again with confirm=true to save. Nothing is ever deleted; mistakes are fixed with reverse_transaction.";

export function describeWrite<T>(label: string, res: WriteResult<T>, what: (plan: T) => string): ToolOut {
  if (!res.ok) return errorOut(`Not saved: ${res.error}`);
  const warn = res.warnings?.length ? ` Warnings: ${res.warnings.join(" ")}` : "";
  if (res.preview) {
    return {
      summary: `PREVIEW, nothing was saved. ${label}: ${what(res.plan)}. Call again with confirm=true to save.${warn}`,
      data: { preview: true, plan: res.plan, warnings: res.warnings ?? [] },
    };
  }
  return {
    summary: `SAVED. ${label}: ${what(res.record)}. ids: ${res.ids.join(", ")}.${warn}`,
    data: { preview: false, ids: res.ids, record: res.record, warnings: res.warnings ?? [] },
  };
}

const money = (minor: unknown, cur: unknown) =>
  typeof minor === "number" && typeof cur === "string" ? formatMoney(minor, cur) : String(minor ?? "?");

type Def<S extends z.ZodType> = {
  name: string;
  title: string;
  description: string;
  scope: ApiScope;
  input: S;
  annotations: Record<string, boolean>;
  run: (args: z.output<S>, c: Ctx) => Promise<ToolOut>;
};

export function registerFinanceTools(server: McpServer, deps: ToolDeps): string[] {
  const limiter = deps.limiter ?? new RateLimiter(120, 60_000);
  const names: string[] = [];

  function define<S extends z.ZodType>(def: Def<S>) {
    names.push(def.name);
    // The SDK infers the handler's types from the schema; we validate through zod ourselves
    // inside `run`'s typed `args`, so a single loose cast at the registration boundary is enough.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (server as any).registerTool(
      def.name,
      { title: def.title, description: def.description, inputSchema: def.input, annotations: def.annotations },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (args: any, ctx: any) => {
        const info = ctx?.http?.authInfo as { extra?: Record<string, unknown>; scopes?: string[] } | undefined;
        const userId = info?.extra?.userId as string | undefined;
        const keyId = info?.extra?.keyId as string | undefined;
        if (!info || !userId || !keyId) return toResult(errorOut("Not authenticated."));
        if (!info.scopes?.includes(def.scope)) {
          return toResult(errorOut(`This API key lacks the ${def.scope} scope. Create a key with that scope in KaguOS (Admin > API).`));
        }
        if (!limiter.take(keyId)) return toResult(errorOut("Rate limit exceeded: 120 requests per minute per API key. Wait a moment and retry."));
        try {
          const db = deps.getDb();
          if (!(await isMember(db, userId))) return toResult(errorOut("This key's owner is no longer a finance member."));
          const out = await def.run(args, { db, actor: { userId, source: "mcp" }, today: deps.today?.() ?? todayInIstanbul() });
          return toResult(out);
        } catch (e) {
          console.error(`[mcp] ${def.name}:`, e instanceof Error ? e.message : "failed");
          // Never echo internals, payloads or keys.
          return toResult(errorOut("The finance service hit an unexpected error. Try again; if it persists, check the server logs."));
        }
      }
    );
  }

  // ---------------------------------------------------------------- reads

  define({
    name: "finance_overview",
    title: "Finance overview",
    description: `Company cash position as of a date (default today): bank balances per account, tax reserve, undeclared KDV, AVAILABLE CASH (bank - reserve - undeclared KDV; an estimate, not tax advice), receivables and overdue, this month's income/expenses/profit, average burn, runway in months, next-30-days expected money in/out, and tax reminders. ${UNITS} Base currency is TRY.`,
    scope: "finance:read",
    input: z.object({ as_of: dateString.optional().describe("Date to compute as of (later entries are left out); default today (Istanbul). Undeclared KDV still uses the current declared-through setting.") }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const o = await getOverviewData(c.db, c.today, a.as_of);
      if ("error" in o) return errorOut(o.error);
      return {
        summary: `As of ${o.today}: available cash ${formatMoney(o.availableCashTryMinor, "TRY")}, bank ${formatMoney(o.bankTryMinor, "TRY")}, receivables ${formatMoney(o.receivablesTryMinor, "TRY")} (overdue ${formatMoney(o.overdueTryMinor, "TRY")}), this month profit ${formatMoney(o.thisMonth.profitTryMinor, "TRY")}, runway ${o.runwayMonths === null ? "n/a (no burn)" : `${o.runwayMonths} months`}.`,
        data: { ...o, settings: undefined },
      };
    },
  });

  define({
    name: "list_transactions",
    title: "List transactions",
    description: `List ledger transactions, newest first, with filters and pagination (page size max 200). status: posted (counts), pending (recurring items awaiting confirmation), void. Reversal rows carry reverses_id. ${UNITS}`,
    scope: "finance:read",
    input: z.object({
      from: dateString.optional(),
      to: dateString.optional(),
      account_id: uuid.optional(),
      category_id: uuid.optional(),
      counterparty_id: uuid.optional(),
      fin_project_id: uuid.optional(),
      currency: currencyCode.optional(),
      status: z.enum(["posted", "pending", "void"]).optional(),
      direction: z.enum(["in", "out", "transfer"]).optional(),
      text: z.string().max(100).optional().describe("Substring of the description."),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(200).default(50),
    }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const { page, page_size, ...filters } = a;
      const r = await listTransactions(c.db, filters, { page, pageSize: page_size });
      return {
        summary: `${r.total} transaction(s) match; showing page ${r.page} (${r.rows.length} rows).`,
        data: { total: r.total, page: r.page, pageSize: r.pageSize, transactions: r.rows },
      };
    },
  });

  define({
    name: "search_finance",
    title: "Search finance",
    description:
      "Free-text search across transactions (description), invoices (internal/official number, notes), clients and vendors, projects and deals. Returns up to 8 hits per kind with ids you can pass to other tools. Minimum 2 characters.",
    scope: "finance:read",
    input: z.object({ query: z.string().min(2).max(100) }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const hits = await searchFinance(c.db, a.query);
      return { summary: `${hits.length} hit(s) for "${a.query}".`, data: { hits } };
    },
  });

  define({
    name: "receivables_aging",
    title: "Receivables aging and DSO",
    description: `Unpaid invoices bucketed by days overdue (current, 1-30, 31-60, 61-90, 90+), with per-client detail and DSO (days sales outstanding, last 90 days). Outstanding = gross - active payment allocations; TRY at the invoice's own rate. ${UNITS}`,
    scope: "finance:read",
    input: z.object({ as_of: dateString.optional().describe("Leave out invoices and payments after this date; default today (Istanbul).") }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const r = await getAgingData(c.db, c.today, a.as_of);
      return {
        summary: `Receivables ${formatMoney(r.totalTryMinor, "TRY")} across ${r.byClient.length} client(s); 90+ days: ${formatMoney(r.buckets.d90_plus, "TRY")}; DSO ${r.dsoDays ?? "n/a"} days.`,
        data: r,
      };
    },
  });

  define({
    name: "list_invoices",
    title: "List invoices",
    description: `List invoices with paid, outstanding, overdue flag and kur farkı (FX difference, TRY) per invoice. Newest first, max 100. status: draft | sent | partially_paid | paid | overdue | void. ${UNITS}`,
    scope: "finance:read",
    input: z.object({
      status: z.enum(["draft", "sent", "partially_paid", "paid", "overdue", "void"]).optional(),
      counterparty_id: uuid.optional(),
      fin_project_id: uuid.optional(),
      from: dateString.optional().describe("Issue date from."),
      to: dateString.optional().describe("Issue date to."),
    }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const all = await listInvoices(c.db, a, c.today);
      const rows = all.slice(0, 100);
      return {
        summary: `${all.length} invoice(s)${all.length > 100 ? " (showing 100)" : ""}; ${all.filter((i) => i.overdue).length} overdue.`,
        data: { invoices: rows },
      };
    },
  });

  define({
    name: "project_profitability",
    title: "Project and client profitability",
    description: `Per project and/or client: contract value, invoiced, paid, outstanding, direct costs, revenue (ex-KDV), margin and margin %, hours and effective hourly rate. TRY figures use each row's own rate. ${UNITS}`,
    scope: "finance:read",
    input: z.object({ group_by: z.enum(["project", "client", "both"]).default("project") }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const r = await getProjectProfitabilityData(c.db);
      const data = a.group_by === "project" ? { projects: r.projects } : a.group_by === "client" ? { clients: r.clients } : r;
      return { summary: `${r.projects.length} project(s), ${r.clients.length} client(s).`, data };
    },
  });

  define({
    name: "cash_forecast",
    title: "Cash forecast",
    description: `Month-by-month cash forecast with best / expected / worst scenarios: recurring rules + charges awaiting confirmation + unpaid invoices by due date + open deals x probability. Starting cash is AVAILABLE cash (after tax reserve and undeclared KDV). ${UNITS}`,
    scope: "finance:read",
    input: z.object({ months: z.number().int().min(1).max(12).default(3) }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const r = await getForecastData(c.db, a.months, c.today);
      if ("error" in r) return errorOut(r.error);
      const last = r.months[r.months.length - 1];
      return {
        summary: `${a.months}-month forecast from ${formatMoney(r.startingCashTryMinor, "TRY")}: end cash expected ${last ? formatMoney(last.endCash.expected, "TRY") : "n/a"} (worst ${last ? formatMoney(last.endCash.worst, "TRY") : "n/a"}, best ${last ? formatMoney(last.endCash.best, "TRY") : "n/a"}).`,
        data: r,
      };
    },
  });

  define({
    name: "upcoming_recurring",
    title: "Upcoming recurring items",
    description: `Recurring income/expenses due in the next N days (default 30, max 366) from active rules, plus pending recurring transactions awaiting confirmation (confirm them with confirm_recurring_item). ${UNITS}`,
    scope: "finance:read",
    input: z.object({ days: z.number().int().min(1).max(366).default(30) }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const r = await getUpcomingRecurring(c.db, a.days, c.today);
      return {
        summary: `${r.upcoming.length} occurrence(s) in the next ${a.days} days; ${r.pendingConfirmation.length} pending confirmation.`,
        data: { upcoming: r.upcoming, pending_confirmation: r.pendingConfirmation },
      };
    },
  });

  define({
    name: "partner_balances",
    title: "Partner balances",
    description: `Per partner: profit share, capital in, draws, profit allocated, adjustments and the running balance (TRY). Positive balance = the company owes the partner. This is an internal agreement of a sole proprietorship, not a legal entity ledger. ${UNITS}`,
    scope: "finance:read",
    input: z.object({}),
    annotations: READ_ANN,
    run: async (_a, c) => {
      const r = await getPartnerBalances(c.db);
      return { summary: `${r.length} partner(s).`, data: { partners: r } };
    },
  });

  define({
    name: "project_payouts",
    title: "Payouts owed per person",
    description: `Per person and per project: their percentage, what it has earned so far, what was paid out and what is still owed (TRY). A share is a cut of the project's posted income, or of income less its direct costs (share_of: revenue | profit), KDV excluded. Negative owed = paid ahead. Separate from the company-wide profit split in partner_balances. ${UNITS}`,
    scope: "finance:read",
    input: z.object({}),
    annotations: READ_ANN,
    run: async (_a, c) => {
      const people = await getProjectPayouts(c.db);
      const owed = people.reduce((s, p) => s + Math.max(0, p.owed_try_minor), 0);
      return { summary: `${formatMoney(owed, "TRY")} still owed across ${people.length} person(s).`, data: { people } };
    },
  });

  define({
    name: "client_payments_owed",
    title: "Client payments still owed",
    description: `Unpaid payments on the clients' agreed payment schedules (the ones the client portal shows), soonest first, with totals per currency. state: overdue | due_soon | upcoming. These are agreed payments, not invoices: receivables_aging covers invoices, so do not add the two together. ${UNITS}`,
    scope: "finance:read",
    input: z.object({}),
    annotations: READ_ANN,
    run: async (_a, c) => {
      const r = await getClientPaymentsOwed(c.db, c.today);
      const totals = r.totals.map((t) => `${formatMoney(t.owed_minor, t.currency)} owed (${formatMoney(t.overdue_minor, t.currency)} overdue)`);
      return { summary: `${r.payments.length} unpaid payment(s)${totals.length ? `: ${totals.join("; ")}` : ""}.`, data: r };
    },
  });

  define({
    name: "list_deals",
    title: "List deals",
    description: `Sales pipeline deals with stage (lead, proposal, negotiation, won, lost), probability %, expected close date and payment schedule. ${UNITS}`,
    scope: "finance:read",
    input: z.object({ stage: z.enum(["lead", "proposal", "negotiation", "won", "lost"]).optional() }),
    annotations: READ_ANN,
    run: async (a, c) => {
      const deals = await listDeals(c.db, a);
      return { summary: `${deals.length} deal(s).`, data: { deals } };
    },
  });

  define({
    name: "pnl_report",
    title: "Profit and loss by month",
    description: `Monthly P&L by category from posted transactions (net of KDV, TRY). Partner draws/capital and transfers are excluded. Months are YYYY-MM, inclusive, at most 36 apart. ${UNITS}`,
    scope: "finance:read",
    input: z.object({ from_month: month, to_month: month }),
    annotations: READ_ANN,
    run: async (a, c) => {
      if (a.from_month > a.to_month) return errorOut("from_month is after to_month.");
      const r = await getPnl(c.db, a.from_month, a.to_month);
      return {
        summary: `P&L ${a.from_month}..${a.to_month}: income ${formatMoney(r.totals.income, "TRY")}, expense ${formatMoney(r.totals.expense, "TRY")}, profit ${formatMoney(r.totals.profit, "TRY")}.`,
        data: r,
      };
    },
  });

  define({
    name: "cashflow_report",
    title: "Cash-flow report by month",
    description: `Actual cash in and out per month by category (gross, TRY) from posted transactions, including partner draws and capital; transfers between own accounts are excluded. ${UNITS}`,
    scope: "finance:read",
    input: z.object({ from_month: month, to_month: month }),
    annotations: READ_ANN,
    run: async (a, c) => {
      if (a.from_month > a.to_month) return errorOut("from_month is after to_month.");
      const r = await getCashflow(c.db, a.from_month, a.to_month);
      return { summary: `Cash flow for ${r.months.length} month(s).`, data: r };
    },
  });

  define({
    name: "get_fx_rate",
    title: "TCMB exchange rate",
    description:
      "The TCMB (Turkish central bank) ForexBuying rate (TRY per 1 unit) that a document dated `date` would use. Weekends and holidays use the previous business day's bulletin. source: tcmb | tcmb_stale (TCMB unreachable, older cached rate) | identity (TRY). Reads only; it never stores anything.",
    scope: "finance:read",
    input: z.object({ date: dateString, currency: currencyCode }),
    annotations: { ...READ_ANN, openWorldHint: true },
    run: async (a, c) => {
      const r = await getFxRateFor(c.db, a.date, a.currency);
      if (!r) return errorOut(`No ${a.currency} rate available for ${a.date}.`);
      return { summary: `${a.currency}/TRY on ${a.date}: ${r.rate} (bulletin ${r.rateDate}, ${r.source}).`, data: r };
    },
  });

  define({
    name: "finance_reference_data",
    title: "Accounts, categories, clients, projects",
    description:
      "Lookup lists you need before writing: accounts (id, currency), categories (id, kind income/expense/transfer/equity), clients/vendors (counterparties), projects, plus settings (enabled currencies, default KDV, tax reserve %). Call this first to find the uuids that record_transaction and record_invoice take.",
    scope: "finance:read",
    input: z.object({}),
    annotations: READ_ANN,
    run: async (_a, c) => {
      const [accounts, categories, counterparties, projects, settings] = await Promise.all([
        fetchAll<FinAccount>(c.db, "fin_accounts", (q) => q.is("archived_at", null)),
        fetchAll<FinCategory>(c.db, "fin_categories", (q) => q.is("archived_at", null)),
        fetchAll<FinCounterparty>(c.db, "fin_counterparties", (q) => q.is("archived_at", null)),
        fetchAll<FinProject>(c.db, "fin_projects", (q) => q.is("archived_at", null)),
        getSettings(c.db),
      ]);
      return {
        summary: `${accounts.length} account(s), ${categories.length} categories, ${counterparties.length} clients/vendors, ${projects.length} project(s).`,
        data: {
          settings: settings && {
            base_currency: settings.base_currency,
            enabled_currencies: settings.enabled_currencies,
            default_kdv_bp: settings.default_kdv_bp,
            tax_reserve_bp: settings.tax_reserve_bp,
          },
          accounts: accounts.map((x) => ({ id: x.id, name: x.name, kind: x.kind, currency: x.currency })),
          categories: categories.map((x) => ({ id: x.id, name: x.name, kind: x.kind, parent_id: x.parent_id })),
          counterparties: counterparties.map((x) => ({ id: x.id, name: x.name, type: x.type })),
          projects: projects.map((x) => ({ id: x.id, name: x.name, status: x.status })),
        },
      };
    },
  });

  // ---------------------------------------------------------------- writes

  define({
    name: "record_transaction",
    title: "Record a transaction",
    description: `Record one real money movement (in, out, or transfer between two own accounts) in the ledger. amount_minor is the document TOTAL; if kdv_bp is given (basis points, 2000 = 20%) the net/KDV split is derived (amount_includes_kdv=false means amount_minor is the net). For USD/EUR the TCMB ForexBuying rate on occurred_on is used automatically (previous business day on weekends); override only with fx_rate_override AND fx_override_reason. status 'pending' records an expected item. ${UNITS} ${WRITE_NOTE}`,
    scope: "finance:write",
    input: recordTransactionSchema.extend({ confirm }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Transaction", await recordTransaction(c.db, c.actor, input, { confirm: ok }), (p) => {
        const r = p as Record<string, unknown>;
        return `${r.direction} ${money(r.amount_minor, r.currency)} on ${r.occurred_on}${r.amount_try_minor != null && r.currency !== "TRY" ? ` (= ${money(r.amount_try_minor, "TRY")})` : ""}`;
      }),
  });

  define({
    name: "record_invoice",
    title: "Record an invoice",
    description: `Record an invoice you issued (KaguOS tracks it; the legal e-Fatura/e-Arşiv is issued elsewhere, put its number in official_number). Give net_minor (before KDV); KDV (default rate from settings) and gross are computed. internal_number is auto "KG-YYYY-NNNN" when omitted. TRY gross uses the TCMB rate on issue_date. milestone_ids marks planned milestones as invoiced. status: draft (default) or sent. ${UNITS} ${WRITE_NOTE}`,
    scope: "finance:write",
    input: recordInvoiceSchema.extend({ confirm }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Invoice", await recordInvoice(c.db, c.actor, input, { confirm: ok }), (p) => {
        const inv = ((p as Record<string, unknown>).invoice ?? p) as Record<string, unknown>;
        return `${inv.internal_number} gross ${money(inv.gross_minor, inv.currency)} (net ${money(inv.net_minor, inv.currency)} + KDV ${money(inv.kdv_minor, inv.currency)}), ${inv.status}`;
      }),
  });

  define({
    name: "record_invoice_payment",
    title: "Record an invoice payment",
    description: `Allocate an incoming payment to one or more invoices. Give EITHER transaction_id (an existing posted 'in' transaction) OR new_transaction (created here as 'in'), plus allocations [{invoice_id, amount_minor}]. Allocation amounts are in the invoice currency, must not exceed what is outstanding or what the payment still has unallocated, and the payment must be in the invoice's currency. For USD/EUR the kur farkı (FX difference, TRY) is computed per allocation. Invoice status becomes partially_paid or paid. ${UNITS} ${WRITE_NOTE}`,
    scope: "finance:write",
    input: z.object({
      transaction_id: uuid.optional(),
      new_transaction: recordTransactionSchema.optional(),
      allocations: z.array(z.object({ invoice_id: uuid, amount_minor: z.number().int().positive() })).min(1).max(50),
      confirm,
    }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Payment", await recordInvoicePayment(c.db, c.actor, input, { confirm: ok }), (p) => {
        const r = p as { allocations?: { internal_number: string; amount_minor: number; currency: string; invoice_status_after: string }[]; kur_farki_total_try_minor?: number };
        const parts = (r.allocations ?? []).map((a) => `${money(a.amount_minor, a.currency)} to ${a.internal_number} (-> ${a.invoice_status_after})`);
        return `${parts.join("; ")}; kur farkı ${money(r.kur_farki_total_try_minor ?? 0, "TRY")}`;
      }),
  });

  define({
    name: "confirm_recurring_item",
    title: "Confirm a recurring item",
    description: `Post a PENDING recurring transaction (see upcoming_recurring), optionally correcting the real amount or date; FX and KDV are recomputed. Only pending rows can be confirmed. ${UNITS} ${WRITE_NOTE}`,
    scope: "finance:write",
    input: confirmRecurringSchema.extend({ confirm }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Recurring item", await confirmRecurringItem(c.db, c.actor, input, { confirm: ok }), (p) => {
        const r = p as Record<string, unknown>;
        return `posted ${money(r.amount_minor, r.currency ?? "TRY")} on ${r.occurred_on}`;
      }),
  });

  define({
    name: "create_deal",
    title: "Create a deal",
    description: `Add a sales-pipeline deal. Give counterparty_id, or counterparty_name (matched case-insensitively, created as a client if new). probability is 0-100. payment_schedule is [{date, amount_minor}] and drives the cash forecast. ${UNITS} ${WRITE_NOTE}`,
    scope: "finance:write",
    input: createDealSchema.extend({ confirm }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Deal", await createDeal(c.db, c.actor, input, { confirm: ok }), (p) => {
        const r = ((p as Record<string, unknown>).deal ?? p) as Record<string, unknown>;
        return `"${r.title}" ${r.stage} ${r.probability}%${r.amount_minor ? ` ${money(r.amount_minor, r.currency)}` : ""}`;
      }),
  });

  define({
    name: "update_deal_stage",
    title: "Move a deal to a stage",
    description: `Change a deal's stage (lead, proposal, negotiation, won, lost). Moving to 'won' also converts it into a project with milestones from its payment_schedule unless convert_to_project=false. A converted deal cannot leave 'won'. ${WRITE_NOTE}`,
    scope: "finance:write",
    input: updateDealStageSchema.extend({ confirm }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Deal stage", await updateDealStage(c.db, c.actor, input, { confirm: ok }), (p) => {
        const r = p as Record<string, unknown>;
        return r.to_stage ? `${r.from_stage} -> ${r.to_stage}${r.new_project ? " + new project" : ""}` : `now ${r.stage}`;
      }),
  });

  define({
    name: "add_recurring_rule",
    title: "Add a recurring rule",
    description: `Add a recurring income/expense (subscription, retainer, fixed cost). interval monthly | yearly | custom (custom needs interval_months). next_date is the first due date. Rules never post silently: each due date creates a PENDING transaction that a person confirms. ${UNITS} ${WRITE_NOTE}`,
    scope: "finance:write",
    input: addRecurringRuleSchema.extend({ confirm }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Recurring rule", await addRecurringRule(c.db, c.actor, input, { confirm: ok }), (p) => {
        const r = p as Record<string, unknown>;
        return `"${r.description}" ${r.direction} ${money(r.amount_minor, r.currency)} ${r.interval}, next ${r.next_date}`;
      }),
  });

  const ruleSummary = (p: unknown) => {
    const r = p as RuleChangePlan;
    const parts = Object.entries(r.changes).map(([k, v]) => `${k} ${String(v.from ?? "none")} → ${String(v.to ?? "none")}`);
    return `"${r.description}": ${parts.join(", ")} (reason: ${r.reason})`;
  };

  define({
    name: "update_recurring_rule",
    title: "Change a recurring rule",
    description: `Change a recurring rule from now on: pass rule_id plus only the fields to change (null clears an optional field), and a reason. Posted history is never touched, and pending rows the rule already created keep their values (confirm or void them separately). The reason is added to the rule's notes with the date, and every change is in the audit log. To stop a rule use end_recurring_rule. Find rule ids with upcoming_recurring (days=366 lists every active rule). ${UNITS} ${WRITE_NOTE}`,
    scope: "finance:write",
    input: updateRecurringRuleSchema.extend({ confirm }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Rule change", await updateRecurringRule(c.db, c.actor, input, { confirm: ok }, c.today), ruleSummary),
  });

  define({
    name: "end_recurring_rule",
    title: "End a recurring rule",
    description: `Stop a recurring rule by setting its end date. Nothing is deleted: the rule and its history stay. No pending rows are created after end_date, and if no occurrence is left the rule is marked inactive. Pending rows already dated after end_date are reported, not removed. A reason is required; it is added to the rule's notes and the audit log. ${WRITE_NOTE}`,
    scope: "finance:write",
    input: endRecurringRuleSchema.extend({ confirm }),
    annotations: WRITE_ANN,
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("End rule", await endRecurringRule(c.db, c.actor, input, { confirm: ok }, c.today), ruleSummary),
  });

  define({
    name: "reverse_transaction",
    title: "Reverse a transaction",
    description: `Correct a POSTED transaction by recording an opposite entry (same amount, currency and rate, reverses_id set). The original is never changed or deleted; both rows stay and net to zero. A transaction can be reversed once and a reversal cannot be reversed; pending rows are not reversed (they are voided in the app). A reason is required. ${WRITE_NOTE}`,
    scope: "finance:write",
    input: reverseTransactionSchema.extend({ confirm }),
    annotations: { ...WRITE_ANN, destructiveHint: true },
    run: async ({ confirm: ok, ...input }, c) =>
      describeWrite("Reversal", await reverseTransaction(c.db, c.actor, input, { confirm: ok }), (p) => {
        const r = p as Record<string, unknown>;
        return `${r.direction} ${money(r.amount_minor, r.currency)} on ${r.occurred_on} reversing ${String(r.reverses_id)}`;
      }),
  });

  // ---------------------------------------------------------- review flags

  define({
    name: "list_review_flags",
    title: "List records flagged for review",
    description:
      "Records flagged for a second look, e.g. a partner loan or reimbursement logged as a normal expense (kind reclassify_partner_ledger) or a possible double count (possible_double_count). A flag never changes the record. Fix the record with the normal tools (e.g. reverse_transaction, then record the right entry), then call resolve_review_flag with a note saying what was done. Default: open flags only.",
    scope: "finance:read",
    input: z.object({ include_resolved: z.boolean().default(false) }),
    annotations: READ_ANN,
    run: async (a, c) => {
      let q = c.db
        .from("fin_review_flags")
        .select("id,record_table,record_id,kind,note,resolved_at,resolution_note,created_at")
        .order("created_at", { ascending: true })
        .limit(500);
      if (!a.include_resolved) q = q.is("resolved_at", null);
      const { data, error } = await q;
      if (error) return errorOut("Could not load review flags.");
      const flags = data ?? [];
      return { summary: `${flags.length} ${a.include_resolved ? "" : "open "}review flag(s).`, data: { flags } };
    },
  });

  define({
    name: "resolve_review_flag",
    title: "Mark a review flag as reviewed",
    description: `Close a review flag once the record has been checked or corrected. A note saying what was decided is required and is kept in the audit log; the flagged record itself is not touched. ${WRITE_NOTE}`,
    scope: "finance:write",
    input: z.object({
      id: uuid,
      note: z.string().trim().min(3).max(1000).describe("What was checked or corrected, e.g. 'Moved to partner ledger: reversed tx … and recorded a draw'."),
      confirm,
    }),
    annotations: WRITE_ANN,
    run: async (a, c) => {
      const { data: flag, error } = await c.db
        .from("fin_review_flags")
        .select("id,kind,note,resolved_at")
        .eq("id", a.id)
        .maybeSingle();
      if (error) return errorOut("Could not load that flag.");
      if (!flag) return errorOut("No review flag with that id.");
      if (flag.resolved_at) return errorOut("That flag is already resolved.");
      const what = `${flag.kind}: "${a.note}"`;
      if (!a.confirm) {
        return { summary: `PREVIEW, nothing was saved. Resolve flag ${a.id} (${what}). Call again with confirm=true to save.`, data: { preview: true, flag } };
      }
      const { error: upErr } = await c.db
        .from("fin_review_flags")
        .update({ resolved_at: new Date().toISOString(), resolution_note: a.note, updated_by: c.actor.userId, source: c.actor.source })
        .eq("id", a.id)
        .is("resolved_at", null);
      if (upErr) return errorOut("Not saved: could not resolve the flag.");
      return { summary: `SAVED. Resolved flag ${a.id} (${what}).`, data: { preview: false, ids: [a.id] } };
    },
  });

  return names;
}
