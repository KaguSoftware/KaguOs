/**
 * Reports and exports. Pure. PLAN §5a / §5b.
 *
 * KDV treatment: monthlyInOut, expensesByCategory and cashBalanceSeries are
 * cash-flavoured (gross, KDV included). pnlReport, projectProfitability and
 * clientProfitability are ex-KDV (net_minor when known, else the gross amount).
 * Everything is TRY minor, posted rows only, reversals netted by sign.
 */
import { invoiceTry } from "./aging";
import { effectiveHourly, margin } from "./metrics";
import {
  accountBalances,
  classifyPosted,
  monthEnd,
  monthOf,
  monthRange,
  monthTotals,
  txTry,
  type Classified,
} from "./readutil";
import type {
  FinAccount,
  FinCategory,
  FinCounterparty,
  FinInvoice,
  FinInvoicePayment,
  FinProject,
  FinTransaction,
} from "./types";

// ---------- monthly series ----------

export function monthlyInOut(
  transactions: FinTransaction[],
  categories: FinCategory[],
  months: string[],
): { month: string; inTryMinor: number; outTryMinor: number }[] {
  const c = classifyPosted(transactions, categories);
  const inc = monthTotals(c, "income");
  const exp = monthTotals(c, "expense");
  return months.map((month) => ({ month, inTryMinor: inc.get(month) ?? 0, outTryMinor: exp.get(month) ?? 0 }));
}

/** Total TRY balance at the end of each month (opening balances included once their date has passed). */
export function cashBalanceSeries(i: {
  accounts: FinAccount[];
  transactions: FinTransaction[];
  latestRates: Record<string, string>;
  months: string[];
}): { month: string; balanceTryMinor: number }[] {
  return i.months.map((month) => ({
    month,
    balanceTryMinor: accountBalances(i.accounts, i.transactions, i.latestRates, monthEnd(month)).reduce(
      (s, a) => s + a.balanceTryMinor,
      0,
    ),
  }));
}

export function expensesByCategory(
  transactions: FinTransaction[],
  categories: FinCategory[],
  months: string[],
): { month: string; byCategory: Record<string, number> }[] {
  const c = classifyPosted(transactions, categories).filter((x) => x.kind === "expense");
  return months.map((month) => {
    const byCategory: Record<string, number> = {};
    for (const x of c) {
      if (monthOf(x.tx.occurred_on) !== month) continue;
      byCategory[x.categoryId] = (byCategory[x.categoryId] ?? 0) + x.sign * txTry(x.tx);
    }
    return { month, byCategory };
  });
}

// ---------- P&L ----------

export type PnlRow = {
  categoryId: string;
  name: string;
  kind: "income" | "expense";
  byMonth: Record<string, number>;
  total: number;
};
export type PnlReport = {
  rows: PnlRow[];
  totals: {
    income: number;
    expense: number;
    profit: number;
    byMonth: Record<string, { income: number; expense: number; profit: number }>;
  };
};

const netTry = (tx: FinTransaction): number => txTry(tx, tx.net_minor ?? tx.amount_minor);

export function pnlReport(
  transactions: FinTransaction[],
  categories: FinCategory[],
  fromMonth: string,
  toMonth: string,
): PnlReport {
  const months = monthRange(fromMonth, toMonth);
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const rows = new Map<string, PnlRow>();
  const byMonth: PnlReport["totals"]["byMonth"] = {};
  for (const m of months) byMonth[m] = { income: 0, expense: 0, profit: 0 };
  let income = 0;
  let expense = 0;
  for (const c of classifyPosted(transactions, categories)) {
    const m = monthOf(c.tx.occurred_on);
    if (m < fromMonth || m > toMonth) continue;
    const v = c.sign * netTry(c.tx);
    const id = c.categoryId === "uncategorized" ? `uncategorized_${c.kind}` : c.categoryId;
    let row = rows.get(id);
    if (!row) {
      row = {
        categoryId: id,
        name: c.categoryId === "uncategorized" ? "Uncategorized" : (names.get(c.categoryId) ?? c.categoryId),
        kind: c.kind,
        byMonth: Object.fromEntries(months.map((x) => [x, 0])),
        total: 0,
      };
      rows.set(id, row);
    }
    row.byMonth[m] += v;
    row.total += v;
    if (c.kind === "income") {
      income += v;
      byMonth[m].income += v;
    } else {
      expense += v;
      byMonth[m].expense += v;
    }
  }
  for (const m of months) byMonth[m].profit = byMonth[m].income - byMonth[m].expense;
  const sorted = [...rows.values()].sort(
    (a, b) => (a.kind === b.kind ? 0 : a.kind === "income" ? -1 : 1) || a.name.localeCompare(b.name),
  );
  return { rows: sorted, totals: { income, expense, profit: income - expense, byMonth } };
}

// ---------- cash flow ----------

/**
 * Actual cash movement per month (gross TRY): every posted in/out row,
 * including equity (draws/capital) and reversals as their own opposite row;
 * transfers between own accounts are excluded (they net to zero).
 * Keys are category names ("Uncategorized" when none).
 */
export function cashflowReport(
  transactions: FinTransaction[],
  categories: FinCategory[],
  accounts: FinAccount[],
  fromMonth: string,
  toMonth: string,
): { months: { month: string; inByCategory: Record<string, number>; outByCategory: Record<string, number>; net: number }[] } {
  void accounts; // reserved for per-account filtering; all accounts are included today
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const months = monthRange(fromMonth, toMonth).map((month) => ({
    month,
    inByCategory: {} as Record<string, number>,
    outByCategory: {} as Record<string, number>,
    net: 0,
  }));
  const idx = new Map(months.map((m) => [m.month, m]));
  for (const tx of transactions) {
    if (tx.status !== "posted" || tx.direction === "transfer") continue;
    const slot = idx.get(monthOf(tx.occurred_on));
    if (!slot) continue;
    const name = (tx.category_id && names.get(tx.category_id)) || "Uncategorized";
    const v = txTry(tx);
    if (tx.direction === "in") {
      slot.inByCategory[name] = (slot.inByCategory[name] ?? 0) + v;
      slot.net += v;
    } else {
      slot.outByCategory[name] = (slot.outByCategory[name] ?? 0) + v;
      slot.net -= v;
    }
  }
  return { months };
}

// ---------- profitability ----------

export type ProjectProfitRow = {
  projectId: string;
  name: string;
  client: string | null;
  currency: string;
  contractMinor: number | null;
  /** Invoiced / paid / outstanding are in the project currency (same-currency invoices only). */
  invoicedMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  directCostTryMinor: number;
  revenueTryMinor: number;
  marginTryMinor: number;
  marginBp: number | null;
  hours: number | null;
  effectiveHourlyTryMinor: number | null;
};

type ProfitInput = {
  projects: FinProject[];
  counterparties: FinCounterparty[];
  invoices: FinInvoice[];
  payments: FinInvoicePayment[];
  transactions: FinTransaction[];
  categories?: FinCategory[];
};

function sumKinds(c: Classified[]): { revenue: number; cost: number } {
  let revenue = 0;
  let cost = 0;
  for (const x of c) {
    const v = x.sign * netTry(x.tx);
    if (x.kind === "income") revenue += v;
    else cost += v;
  }
  return { revenue, cost };
}

function paidByInvoice(payments: FinInvoicePayment[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of payments) if (p.status === "active") m.set(p.invoice_id, (m.get(p.invoice_id) ?? 0) + p.amount_minor);
  return m;
}

const BILLED = (inv: FinInvoice) => inv.status !== "draft" && inv.status !== "void";

/** Revenue = posted income rows (ex-KDV) tagged to the project; cost = expense rows. */
export function projectProfitability(i: ProfitInput): ProjectProfitRow[] {
  const cats = i.categories ?? [];
  const classified = classifyPosted(i.transactions, cats);
  const paid = paidByInvoice(i.payments);
  const names = new Map(i.counterparties.map((c) => [c.id, c.name]));
  return i.projects.map((p) => {
    const cur = p.currency ?? "TRY";
    const invs = i.invoices.filter((v) => v.fin_project_id === p.id && BILLED(v) && v.currency === cur);
    const invoiced = invs.reduce((s, v) => s + v.gross_minor, 0);
    const paidMinor = invs.reduce((s, v) => s + (paid.get(v.id) ?? 0), 0);
    const { revenue, cost } = sumKinds(classified.filter((x) => x.tx.fin_project_id === p.id));
    const m = margin(revenue, cost);
    return {
      projectId: p.id,
      name: p.name,
      client: p.counterparty_id ? (names.get(p.counterparty_id) ?? null) : null,
      currency: cur,
      contractMinor: p.contract_value_minor,
      invoicedMinor: invoiced,
      paidMinor,
      outstandingMinor: invoiced - paidMinor,
      directCostTryMinor: cost,
      revenueTryMinor: revenue,
      marginTryMinor: m.marginMinor,
      marginBp: m.marginBp,
      hours: p.hours,
      effectiveHourlyTryMinor: effectiveHourly(revenue, p.hours),
    };
  });
}

export type ClientProfitRow = {
  counterpartyId: string;
  name: string;
  projectCount: number;
  invoicedTryMinor: number;
  paidTryMinor: number;
  outstandingTryMinor: number;
  directCostTryMinor: number;
  revenueTryMinor: number;
  marginTryMinor: number;
  marginBp: number | null;
  hours: number | null;
  effectiveHourlyTryMinor: number | null;
};

/** Per counterparty: ALL their tagged transactions/invoices (project-less ones too), TRY at each row's own rate. */
export function clientProfitability(i: ProfitInput): ClientProfitRow[] {
  const classified = classifyPosted(i.transactions, i.categories ?? []);
  const paid = new Map<string, number>();
  const invById = new Map(i.invoices.map((v) => [v.id, v]));
  for (const p of i.payments) {
    if (p.status !== "active") continue;
    const inv = invById.get(p.invoice_id);
    if (!inv || !BILLED(inv)) continue;
    const key = inv.counterparty_id ?? "";
    paid.set(key, (paid.get(key) ?? 0) + invoiceTry(inv, p.amount_minor));
  }
  const rows: ClientProfitRow[] = [];
  for (const cp of i.counterparties) {
    const projects = i.projects.filter((p) => p.counterparty_id === cp.id);
    const invoiced = i.invoices
      .filter((v) => v.counterparty_id === cp.id && BILLED(v))
      .reduce((s, v) => s + invoiceTry(v, v.gross_minor), 0);
    const { revenue, cost } = sumKinds(classified.filter((x) => x.tx.counterparty_id === cp.id));
    if (projects.length === 0 && invoiced === 0 && revenue === 0 && cost === 0) continue;
    const hoursKnown = projects.some((p) => p.hours != null);
    const hours = hoursKnown ? projects.reduce((s, p) => s + (p.hours ?? 0), 0) : null;
    const m = margin(revenue, cost);
    const paidTry = paid.get(cp.id) ?? 0;
    rows.push({
      counterpartyId: cp.id,
      name: cp.name,
      projectCount: projects.length,
      invoicedTryMinor: invoiced,
      paidTryMinor: paidTry,
      outstandingTryMinor: invoiced - paidTry,
      directCostTryMinor: cost,
      revenueTryMinor: revenue,
      marginTryMinor: m.marginMinor,
      marginBp: m.marginBp,
      hours,
      effectiveHourlyTryMinor: effectiveHourly(revenue, hours),
    });
  }
  return rows.sort((a, b) => b.revenueTryMinor - a.revenueTryMinor || a.name.localeCompare(b.name));
}

// ---------- CSV ----------

/** Plain decimal string for a minor amount ("1234.56", "-0.05"), 2 decimals, never localised. */
export function decimalString(minor: number): string {
  const neg = minor < 0;
  const abs = BigInt(Math.abs(minor));
  const s = `${abs / BigInt(100)}.${String(abs % BigInt(100)).padStart(2, "0")}`;
  return neg ? `-${s}` : s;
}

function rateString(bp: number | null): string {
  if (bp == null) return "";
  return bp % 100 === 0 ? String(bp / 100) : (bp / 100).toFixed(2).replace(/0+$/, "");
}

export const ACCOUNTANT_COLUMNS = [
  "date", "direction", "description", "counterparty", "category", "currency", "amount", "net",
  "kdv_rate", "kdv", "gross", "fx_rate", "fx_rate_date", "fx_source", "amount_try",
  "official_invoice_no", "internal_invoice_no", "status",
] as const;

/**
 * One row per posted transaction in `month` (YYYY-MM), by date. `amount` and
 * `gross` are the transaction amount (gross); `net` = net_minor, or gross - KDV
 * when unknown. Invoice numbers come from active payment allocations of the
 * row (multiple joined with "; "). status = "reversal" for reversing rows,
 * else "posted". Amounts are in the transaction currency; `amount_try` in TRY.
 */
export function accountantExportRows(i: {
  month: string;
  transactions: FinTransaction[];
  categories: FinCategory[];
  counterparties: FinCounterparty[];
  invoices: FinInvoice[];
  payments: FinInvoicePayment[];
}): Record<string, string>[] {
  const cats = new Map(i.categories.map((c) => [c.id, c.name]));
  const cps = new Map(i.counterparties.map((c) => [c.id, c.name]));
  const invs = new Map(i.invoices.map((v) => [v.id, v]));
  const byTx = new Map<string, FinInvoice[]>();
  for (const p of i.payments) {
    if (p.status !== "active") continue;
    const inv = invs.get(p.invoice_id);
    if (!inv) continue;
    const list = byTx.get(p.transaction_id) ?? [];
    if (!list.includes(inv)) list.push(inv);
    byTx.set(p.transaction_id, list);
  }
  return i.transactions
    .filter((t) => t.status === "posted" && monthOf(t.occurred_on) === i.month)
    .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on) || a.created_at.localeCompare(b.created_at))
    .map((t) => {
      const kdv = t.kdv_minor ?? 0;
      const linked = byTx.get(t.id) ?? [];
      return {
        date: t.occurred_on,
        direction: t.direction,
        description: t.description ?? "",
        counterparty: t.counterparty_id ? (cps.get(t.counterparty_id) ?? "") : "",
        category: t.category_id ? (cats.get(t.category_id) ?? "") : "",
        currency: t.currency,
        amount: decimalString(t.amount_minor),
        net: decimalString(t.net_minor ?? t.amount_minor - kdv),
        kdv_rate: rateString(t.kdv_bp),
        kdv: decimalString(kdv),
        gross: decimalString(t.amount_minor),
        fx_rate: t.fx_rate ?? "",
        fx_rate_date: t.fx_rate_date ?? "",
        fx_source: t.fx_source ?? "",
        amount_try: decimalString(txTry(t)),
        official_invoice_no: linked.map((v) => v.official_number ?? "").filter(Boolean).join("; "),
        internal_invoice_no: linked.map((v) => v.internal_number).join("; "),
        status: t.reverses_id ? "reversal" : "posted",
      };
    });
}

/**
 * RFC 4180: comma separated, CRLF line ends (no trailing CRLF), fields with
 * comma / quote / CR / LF quoted with doubled quotes. Starts with a UTF-8 BOM.
 * Header = keys of the first row, then any new keys in first-seen order.
 */
export function toCsv(rows: Record<string, string>[]): string {
  const bom = String.fromCharCode(0xfeff);
  const headers: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!headers.includes(k)) headers.push(k);
  const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [headers.map(esc).join(",")];
  for (const r of rows) lines.push(headers.map((h) => esc(r[h] ?? "")).join(","));
  return bom + (headers.length ? lines.join("\r\n") : "");
}

