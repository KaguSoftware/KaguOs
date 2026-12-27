import "server-only";
import { fetchAll, getLatestRates } from "@/lib/fin/queries";
import { buildAging, openInvoices, type AgingReport } from "@/lib/fin/aging";
import {
  cashflowReport,
  pnlReport,
  projectProfitability,
  type PnlReport,
  type ProjectProfitRow,
} from "@/lib/fin/reports";
import type { FinDb } from "@/lib/fin/service/common";
import type {
  FinCategory,
  FinCounterparty,
  FinInvoice,
  FinInvoicePayment,
  FinPartner,
  FinPartnerLedgerEntry,
  FinProject,
  FinTaxReserveEntry,
  FinTransaction,
} from "@/lib/fin/types";

export const REPORT_KEYS = ["pnl", "cashflow", "aging", "projects", "partners", "reserve"] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export type StatementRow = {
  entry: FinPartnerLedgerEntry;
  partnerName: string;
  /** Running balance of that partner after this entry (TRY minor). */
  balanceMinor: number;
};

export type ReportData = {
  from: string;
  to: string;
  pnl: PnlReport;
  cashflow: ReturnType<typeof cashflowReport>;
  aging: AgingReport;
  projects: ProjectProfitRow[];
  statement: { opening: { partnerName: string; balanceMinor: number }[]; rows: StatementRow[] };
  reserve: { balanceMinor: number; entries: FinTaxReserveEntry[] };
  // raw inputs the accountant export needs
  transactions: FinTransaction[];
  categories: FinCategory[];
  counterparties: FinCounterparty[];
  invoices: FinInvoice[];
  payments: FinInvoicePayment[];
};

/** What the reports screen shows. The raw rows stay on the server. */
export type ReportSummary = Omit<ReportData, "transactions" | "categories" | "counterparties" | "invoices" | "payments">;

export function reportSummary(d: ReportData): ReportSummary {
  const { from, to, pnl, cashflow, aging, projects, statement, reserve } = d;
  return { from, to, pnl, cashflow, aging, projects, statement, reserve };
}

const notVoid = (q: { neq(c: string, v: string): unknown }) => q.neq("status", "void");

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (v: string | null | undefined): v is string => !!v && MONTH.test(v);

/** Partner ledger as a statement: running balance per partner, plus balances before `from`. */
export function buildStatement(
  partners: FinPartner[],
  ledger: FinPartnerLedgerEntry[],
  from: string,
  to: string
): ReportData["statement"] {
  const names = new Map(partners.map((p) => [p.id, p.name]));
  const sorted = [...ledger]
    .filter((e) => e.status === "posted")
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at));
  const running = new Map<string, number>();
  const rows: StatementRow[] = [];
  for (const e of sorted) {
    const m = e.entry_date.slice(0, 7);
    const bal = (running.get(e.partner_id) ?? 0) + e.amount_minor;
    running.set(e.partner_id, bal);
    if (m >= from && m <= to) {
      rows.push({ entry: e, partnerName: names.get(e.partner_id) ?? "Unknown", balanceMinor: bal });
    }
  }
  const opening = partners.map((p) => ({
    partnerName: p.name,
    balanceMinor: sorted
      .filter((e) => e.partner_id === p.id && e.entry_date.slice(0, 7) < from)
      .reduce((s, e) => s + e.amount_minor, 0),
  }));
  return { opening, rows };
}

export async function loadReportData(db: FinDb, from: string, to: string, today: string): Promise<ReportData> {
  const [transactions, categories, accounts, counterparties, projects, invoices, payments, partners, ledger, reserve, rates] =
    await Promise.all([
      fetchAll<FinTransaction>(db, "fin_transactions", notVoid),
      fetchAll<FinCategory>(db, "fin_categories"),
      fetchAll<import("@/lib/fin/types").FinAccount>(db, "fin_accounts"),
      fetchAll<FinCounterparty>(db, "fin_counterparties"),
      fetchAll<FinProject>(db, "fin_projects"),
      fetchAll<FinInvoice>(db, "fin_invoices"),
      fetchAll<FinInvoicePayment>(db, "fin_invoice_payments", (q) => q.eq("status", "active")),
      fetchAll<FinPartner>(db, "fin_partners"),
      fetchAll<FinPartnerLedgerEntry>(db, "fin_partner_ledger", (q) => q.neq("kind", "project_payout")),
      fetchAll<FinTaxReserveEntry>(db, "fin_tax_reserve_ledger", (q) => q.order("entry_date", { ascending: false })),
      getLatestRates(db),
    ]);
  const names = Object.fromEntries(counterparties.map((c) => [c.id, c.name]));
  const posted = reserve.filter((e) => e.status === "posted");
  return {
    from,
    to,
    pnl: pnlReport(transactions, categories, from, to),
    cashflow: cashflowReport(transactions, categories, accounts, from, to),
    aging: buildAging(openInvoices(invoices, payments, rates, names), today),
    projects: projectProfitability({ projects, counterparties, invoices, payments, transactions, categories }),
    statement: buildStatement(partners, ledger, from, to),
    reserve: { balanceMinor: posted.reduce((s, e) => s + e.amount_minor, 0), entries: reserve },
    transactions,
    categories,
    counterparties,
    invoices,
    payments,
  };
}
