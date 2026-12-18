import "server-only";
import { allRowsOrThrow, rowsOrThrow } from "@/lib/data/query";
import type { SessionContext } from "@/lib/data/session";
import type {
  FinAccount,
  FinCategory,
  FinCounterparty,
  FinDeal,
  FinFxRate,
  FinInvoice,
  FinInvoicePayment,
  FinRecurringRule,
  FinSettings,
  FinTaxReserveEntry,
  FinTransaction,
} from "@/lib/fin/types";

/** Everything the overview and the report-style screens read, in one wave. */
export type LedgerSnapshot = {
  accounts: FinAccount[];
  categories: FinCategory[];
  counterparties: FinCounterparty[];
  transactions: FinTransaction[];
  reserve: FinTaxReserveEntry[];
  invoices: FinInvoice[];
  payments: FinInvoicePayment[];
  recurring: FinRecurringRule[];
  deals: FinDeal[];
  /** currency -> latest TCMB forex_buying. */
  latestRates: Record<string, string>;
};

/**
 * The ledger is read whole (paged past PostgREST's 1000-row cap) rather than
 * summarised in SQL: the pure read models in lib/fin/ are the one definition of
 * "balance", "burn" and "available cash", and the MCP tools use the same ones,
 * so the page and Claude can never disagree.
 */
export async function loadLedgerSnapshot(
  ctx: SessionContext,
  settings: FinSettings
): Promise<LedgerSnapshot> {
  const db = ctx.supabase;
  const currencies = settings.enabled_currencies.filter((c) => c !== settings.base_currency);
  const [accounts, categories, counterparties, transactions, reserve, invoices, payments, recurring, deals, rates] =
    await Promise.all([
      rowsOrThrow(db.from("fin_accounts").select("*"), "fin_accounts"),
      rowsOrThrow(db.from("fin_categories").select("*"), "fin_categories"),
      rowsOrThrow(db.from("fin_counterparties").select("*"), "fin_counterparties"),
      allRowsOrThrow<FinTransaction>(
        (from, to) =>
          db
            .from("fin_transactions")
            .select("*", { count: "exact" })
            .neq("status", "void")
            .order("id")
            .range(from, to),
        "fin_transactions"
      ),
      allRowsOrThrow<FinTaxReserveEntry>(
        (from, to) =>
          db.from("fin_tax_reserve_ledger").select("*", { count: "exact" }).order("id").range(from, to),
        "fin_tax_reserve_ledger"
      ),
      rowsOrThrow(db.from("fin_invoices").select("*"), "fin_invoices"),
      rowsOrThrow(db.from("fin_invoice_payments").select("*"), "fin_invoice_payments"),
      rowsOrThrow(db.from("fin_recurring_rules").select("*").eq("active", true), "fin_recurring_rules"),
      rowsOrThrow(db.from("fin_deals").select("*"), "fin_deals"),
      currencies.length === 0
        ? Promise.resolve([] as FinFxRate[])
        : rowsOrThrow(
            db
              .from("fin_fx_rates")
              .select("*")
              .in("currency", currencies)
              .order("rate_date", { ascending: false })
              .limit(currencies.length * 14),
            "fin_fx_rates"
          ),
    ]);

  const latestRates: Record<string, string> = {};
  for (const r of rates as FinFxRate[]) {
    if (!latestRates[r.currency] && r.forex_buying) latestRates[r.currency] = r.forex_buying;
  }
  return {
    accounts: accounts as FinAccount[],
    categories: categories as FinCategory[],
    counterparties: counterparties as FinCounterparty[],
    transactions,
    reserve,
    invoices: invoices as FinInvoice[],
    payments: payments as FinInvoicePayment[],
    recurring: recurring as FinRecurringRule[],
    deals: deals as FinDeal[],
    latestRates,
  };
}
