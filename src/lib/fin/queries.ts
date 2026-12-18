import { buildAging, creditSalesTry, dso, openInvoices, type AgingReport } from "./aging";
import { buildForecast, type ForecastMonth } from "./forecast";
import { isoAddDays } from "./fx";
import { convertMinor } from "./money";
import { computeOverview, type Overview } from "./overview";
import { partnerBalance } from "./partners";
import {
  cashflowReport,
  clientProfitability,
  pnlReport,
  projectProfitability,
  type ClientProfitRow,
  type PnlReport,
  type ProjectProfitRow,
} from "./reports";
import { occurrencesBetween } from "./recurring";
import { todayIstanbul, likeEscape, type FinDb } from "./service/common";
import { getOrFetchRate } from "./service/fx";
import type {
  FinAccount,
  FinCategory,
  FinCounterparty,
  FinDeal,
  FinFxRate,
  FinInvoice,
  FinInvoicePayment,
  FinPartner,
  FinPartnerLedgerEntry,
  FinProject,
  FinRecurringRule,
  FinSettings,
  FinTaxReserveEntry,
  FinTransaction,
} from "./types";

/**
 * Read helpers: fetch rows (paged past PostgREST's 1000-row cap) and hand them
 * to the pure read models. They take a `db` so UI pages (RLS client) and MCP
 * tools (service client) share one implementation. Only `status='posted'` rows
 * count in any total (PLAN §5a); the read models filter, we just don't send void rows.
 */

const PAGE = 1000;

// A structural stand-in for a PostgREST filter builder: just enough to refine and page.
type Refine = (q: any) => any; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function fetchAll<T>(db: FinDb, table: string, refine?: Refine): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q: unknown = db.from(table).select("*");
    if (refine) q = refine(q);
    const { data, error } = await (q as { range(a: number, b: number): Promise<{ data: T[] | null; error: { message: string } | null }> }).range(
      from,
      from + PAGE - 1
    );
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function getSettings(db: FinDb): Promise<FinSettings | null> {
  const { data } = await db.from("fin_settings").select("*").limit(1);
  return ((data ?? []) as FinSettings[])[0] ?? null;
}

/** Latest cached TCMB ForexBuying per currency: { USD: "34.1234", ... }. */
export async function getLatestRates(db: FinDb): Promise<Record<string, string>> {
  const { data } = await db
    .from("fin_fx_rates")
    .select("*")
    .gte("rate_date", isoAddDays(todayIstanbul(), -45))
    .order("rate_date", { ascending: false })
    .limit(500);
  const out: Record<string, string> = {};
  for (const r of (data ?? []) as FinFxRate[]) {
    if (r.forex_buying && !(r.currency in out)) out[r.currency] = String(r.forex_buying);
  }
  return out;
}

const names = (cps: FinCounterparty[]) => Object.fromEntries(cps.map((c) => [c.id, c.name]));
const notVoid: Refine = (q) => q.neq("status", "void");

export type OverviewData = Overview & { today: string; settings: FinSettings | null };

export async function getOverviewData(db: FinDb, today: string = todayIstanbul()): Promise<OverviewData | { error: string }> {
  const settings = await getSettings(db);
  if (!settings) return { error: "Finance settings are not set up yet." };
  const [accounts, categories, transactions, reserve, invoices, payments, recurring, cps, latestRates] = await Promise.all([
    fetchAll<FinAccount>(db, "fin_accounts"),
    fetchAll<FinCategory>(db, "fin_categories"),
    fetchAll<FinTransaction>(db, "fin_transactions", notVoid),
    fetchAll<FinTaxReserveEntry>(db, "fin_tax_reserve_ledger", (q) => q.eq("status", "posted")),
    fetchAll<FinInvoice>(db, "fin_invoices"),
    fetchAll<FinInvoicePayment>(db, "fin_invoice_payments", (q) => q.eq("status", "active")),
    fetchAll<FinRecurringRule>(db, "fin_recurring_rules", (q) => q.eq("active", true)),
    fetchAll<FinCounterparty>(db, "fin_counterparties"),
    getLatestRates(db),
  ]);
  const overview = computeOverview({
    today,
    settings,
    accounts,
    transactions,
    categories,
    reserve,
    invoices,
    payments,
    recurring,
    latestRates,
    counterpartyNames: names(cps),
  });
  return { ...overview, today, settings };
}

export type TransactionFilters = {
  from?: string;
  to?: string;
  account_id?: string;
  category_id?: string;
  counterparty_id?: string;
  fin_project_id?: string;
  currency?: string;
  status?: "pending" | "posted" | "void";
  direction?: "in" | "out" | "transfer";
  text?: string;
};

export type Page = { page?: number; pageSize?: number };

export async function listTransactions(db: FinDb, filters: TransactionFilters = {}, page: Page = {}) {
  const pageSize = Math.min(Math.max(page.pageSize ?? 50, 1), 200);
  const pageNo = Math.max(page.page ?? 1, 1);
  let q = db.from("fin_transactions").select("*", { count: "exact" });
  if (filters.from) q = q.gte("occurred_on", filters.from);
  if (filters.to) q = q.lte("occurred_on", filters.to);
  if (filters.account_id) q = q.eq("account_id", filters.account_id);
  if (filters.category_id) q = q.eq("category_id", filters.category_id);
  if (filters.counterparty_id) q = q.eq("counterparty_id", filters.counterparty_id);
  if (filters.fin_project_id) q = q.eq("fin_project_id", filters.fin_project_id);
  if (filters.currency) q = q.eq("currency", filters.currency);
  if (filters.status) q = q.eq("status", filters.status);
  if (filters.direction) q = q.eq("direction", filters.direction);
  if (filters.text) q = q.ilike("description", `%${likeEscape(filters.text)}%`);
  const start = (pageNo - 1) * pageSize;
  const { data, error, count } = await q
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .range(start, start + pageSize - 1);
  if (error) throw new Error(`fin_transactions: ${error.message}`);
  return { rows: (data ?? []) as FinTransaction[], total: count ?? (data ?? []).length, page: pageNo, pageSize };
}

export type SearchHit = { kind: "transaction" | "invoice" | "client" | "project" | "deal"; id: string; title: string; detail: string };

export async function searchFinance(db: FinDb, text: string, limit = 8): Promise<SearchHit[]> {
  const q = text.trim();
  if (q.length < 2) return [];
  const pat = `%${likeEscape(q)}%`;
  const run = async <T extends { id: string }>(table: string, cols: string[]) => {
    const seen = new Map<string, T>();
    for (const col of cols) {
      const { data } = await db.from(table).select("*").ilike(col, pat).limit(limit);
      for (const r of (data ?? []) as T[]) if (!seen.has(r.id)) seen.set(r.id, r);
    }
    return [...seen.values()].slice(0, limit);
  };
  const [txs, invs, cps, projs, deals] = await Promise.all([
    run<FinTransaction>("fin_transactions", ["description"]),
    run<FinInvoice>("fin_invoices", ["internal_number", "official_number", "notes"]),
    run<FinCounterparty>("fin_counterparties", ["name", "email"]),
    run<FinProject>("fin_projects", ["name"]),
    run<FinDeal>("fin_deals", ["title"]),
  ]);
  return [
    ...txs.map((t) => ({
      kind: "transaction" as const,
      id: t.id,
      title: t.description ?? "(no description)",
      detail: `${t.occurred_on} ${t.direction} ${t.amount_minor} ${t.currency} ${t.status}`,
    })),
    ...invs.map((i) => ({
      kind: "invoice" as const,
      id: i.id,
      title: i.internal_number,
      detail: `${i.issue_date} ${i.gross_minor} ${i.currency} ${i.status}${i.official_number ? ` ${i.official_number}` : ""}`,
    })),
    ...cps.map((c) => ({ kind: "client" as const, id: c.id, title: c.name, detail: c.type })),
    ...projs.map((p) => ({ kind: "project" as const, id: p.id, title: p.name, detail: p.status })),
    ...deals.map((d) => ({ kind: "deal" as const, id: d.id, title: d.title, detail: `${d.stage} ${d.probability}%` })),
  ];
}

export type AgingData = AgingReport & { today: string; dsoDays: number | null; receivablesTryMinor: number };

export async function getAgingData(db: FinDb, today: string = todayIstanbul()): Promise<AgingData> {
  const [invoices, payments, cps, rates] = await Promise.all([
    fetchAll<FinInvoice>(db, "fin_invoices"),
    fetchAll<FinInvoicePayment>(db, "fin_invoice_payments", (q) => q.eq("status", "active")),
    fetchAll<FinCounterparty>(db, "fin_counterparties"),
    getLatestRates(db),
  ]);
  const open = openInvoices(invoices, payments, rates, names(cps));
  const report = buildAging(open, today);
  const days = 90;
  return {
    ...report,
    today,
    receivablesTryMinor: report.totalTryMinor,
    dsoDays: dso({
      receivablesTryMinor: report.totalTryMinor,
      creditSalesTryMinor: creditSalesTry(invoices, today, days, rates),
      days,
    }),
  };
}

export type InvoiceFilters = { status?: string; counterparty_id?: string; from?: string; to?: string; fin_project_id?: string };

export type InvoiceListItem = FinInvoice & {
  paid_minor: number;
  outstanding_minor: number;
  client_name: string | null;
  kur_farki_try_minor: number;
  overdue: boolean;
};

export async function listInvoices(db: FinDb, filters: InvoiceFilters = {}, today: string = todayIstanbul()): Promise<InvoiceListItem[]> {
  const [invoices, payments, cps] = await Promise.all([
    fetchAll<FinInvoice>(db, "fin_invoices", (q) => {
      let r = q;
      if (filters.status) r = r.eq("status", filters.status);
      if (filters.counterparty_id) r = r.eq("counterparty_id", filters.counterparty_id);
      if (filters.fin_project_id) r = r.eq("fin_project_id", filters.fin_project_id);
      if (filters.from) r = r.gte("issue_date", filters.from);
      if (filters.to) r = r.lte("issue_date", filters.to);
      return r.order("issue_date", { ascending: false });
    }),
    fetchAll<FinInvoicePayment>(db, "fin_invoice_payments", (q) => q.eq("status", "active")),
    fetchAll<FinCounterparty>(db, "fin_counterparties"),
  ]);
  const nm = names(cps);
  return invoices.map((inv) => {
    const mine = payments.filter((p) => p.invoice_id === inv.id);
    const paid = mine.reduce((s, p) => s + p.amount_minor, 0);
    const outstanding = inv.gross_minor - paid;
    return {
      ...inv,
      paid_minor: paid,
      outstanding_minor: outstanding,
      client_name: inv.counterparty_id ? (nm[inv.counterparty_id] ?? null) : null,
      kur_farki_try_minor: mine.reduce((s, p) => s + (p.kur_farki_try_minor ?? 0), 0),
      overdue: inv.status !== "void" && inv.status !== "draft" && outstanding > 0 && !!inv.due_date && inv.due_date < today,
    };
  });
}

export async function getProjectProfitabilityData(
  db: FinDb
): Promise<{ projects: ProjectProfitRow[]; clients: ClientProfitRow[] }> {
  const [projects, counterparties, invoices, payments, transactions, categories] = await Promise.all([
    fetchAll<FinProject>(db, "fin_projects"),
    fetchAll<FinCounterparty>(db, "fin_counterparties"),
    fetchAll<FinInvoice>(db, "fin_invoices"),
    fetchAll<FinInvoicePayment>(db, "fin_invoice_payments", (q) => q.eq("status", "active")),
    fetchAll<FinTransaction>(db, "fin_transactions", notVoid),
    fetchAll<FinCategory>(db, "fin_categories"),
  ]);
  const input = { projects, counterparties, invoices, payments, transactions, categories };
  return { projects: projectProfitability(input), clients: clientProfitability(input) };
}

export async function getForecastData(
  db: FinDb,
  months = 3,
  today: string = todayIstanbul()
): Promise<{ months: ForecastMonth[]; startingCashTryMinor: number } | { error: string }> {
  const overview = await getOverviewData(db, today);
  if ("error" in overview) return overview;
  const [recurring, invoices, payments, deals, cps, rates] = await Promise.all([
    fetchAll<FinRecurringRule>(db, "fin_recurring_rules", (q) => q.eq("active", true)),
    fetchAll<FinInvoice>(db, "fin_invoices"),
    fetchAll<FinInvoicePayment>(db, "fin_invoice_payments", (q) => q.eq("status", "active")),
    fetchAll<FinDeal>(db, "fin_deals"),
    fetchAll<FinCounterparty>(db, "fin_counterparties"),
    getLatestRates(db),
  ]);
  const forecast = buildForecast({
    today,
    months: Math.min(Math.max(months, 1), 12),
    startingCashMinor: overview.availableCashTryMinor,
    recurring,
    openInvoices: openInvoices(invoices, payments, rates, names(cps)),
    deals,
    latestRates: rates,
  });
  return { months: forecast, startingCashTryMinor: overview.availableCashTryMinor };
}

export type UpcomingRecurring = {
  date: string;
  rule_id: string;
  description: string;
  direction: "in" | "out";
  amount_minor: number;
  currency: string;
  amount_try_minor: number | null;
};

/** Rule occurrences in [today, today+days], oldest first, plus pending (unconfirmed) rows. */
export async function getUpcomingRecurring(db: FinDb, days = 30, today: string = todayIstanbul()) {
  const to = isoAddDays(today, Math.min(Math.max(days, 1), 366));
  const [rules, rates, pending] = await Promise.all([
    fetchAll<FinRecurringRule>(db, "fin_recurring_rules", (q) => q.eq("active", true)),
    getLatestRates(db),
    fetchAll<FinTransaction>(db, "fin_transactions", (q) => q.eq("status", "pending")),
  ]);
  const toTry = (minor: number, cur: string) => (cur === "TRY" ? minor : rates[cur] ? convertMinor(minor, rates[cur]) : null);
  const upcoming: UpcomingRecurring[] = [];
  for (const r of rules) {
    for (const date of occurrencesBetween(r, today > r.next_date ? today : r.next_date, to)) {
      upcoming.push({
        date,
        rule_id: r.id,
        description: r.description,
        direction: r.direction,
        amount_minor: r.amount_minor,
        currency: r.currency,
        amount_try_minor: toTry(r.amount_minor, r.currency),
      });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  return { upcoming, pendingConfirmation: pending };
}

export async function getPartnerBalances(db: FinDb) {
  const [partners, ledger] = await Promise.all([
    fetchAll<FinPartner>(db, "fin_partners"),
    fetchAll<FinPartnerLedgerEntry>(db, "fin_partner_ledger", (q) => q.neq("kind", "project_payout")),
  ]);
  return partners.map((p) => {
    const mine = ledger.filter((e) => e.partner_id === p.id);
    const sum = (kind: string) => mine.filter((e) => e.kind === kind && e.status === "posted").reduce((s, e) => s + e.amount_minor, 0);
    return {
      partner_id: p.id,
      name: p.name,
      active: p.active,
      profit_share_bp: p.profit_share_bp,
      capital_in_try_minor: sum("capital_in"),
      draws_try_minor: sum("draw"),
      profit_allocated_try_minor: sum("profit_allocation"),
      adjustments_try_minor: sum("adjustment"),
      balance_try_minor: partnerBalance(mine),
    };
  });
}

export async function listDeals(db: FinDb, filters: { stage?: string } = {}) {
  const [deals, cps] = await Promise.all([
    fetchAll<FinDeal>(db, "fin_deals", (q) => (filters.stage ? q.eq("stage", filters.stage) : q)),
    fetchAll<FinCounterparty>(db, "fin_counterparties"),
  ]);
  const nm = names(cps);
  return deals.map((d) => ({ ...d, client_name: d.counterparty_id ? (nm[d.counterparty_id] ?? null) : null }));
}

export async function getPnl(db: FinDb, fromMonth: string, toMonth: string): Promise<PnlReport> {
  const [transactions, categories] = await Promise.all([
    fetchAll<FinTransaction>(db, "fin_transactions", notVoid),
    fetchAll<FinCategory>(db, "fin_categories"),
  ]);
  return pnlReport(transactions, categories, fromMonth, toMonth);
}

export async function getCashflow(db: FinDb, fromMonth: string, toMonth: string) {
  const [transactions, categories, accounts] = await Promise.all([
    fetchAll<FinTransaction>(db, "fin_transactions", notVoid),
    fetchAll<FinCategory>(db, "fin_categories"),
    fetchAll<FinAccount>(db, "fin_accounts"),
  ]);
  return cashflowReport(transactions, categories, accounts, fromMonth, toMonth);
}

/** The rate a document dated `date` would get (cache, then TCMB). Read-only: never writes the cache. */
export async function getFxRateFor(db: FinDb, date: string, currency: string) {
  return getOrFetchRate(db, date, currency, { persist: false });
}
