import "server-only";
import { allRowsOrThrow, rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import type { SessionContext } from "@/lib/data/session";
import type {
  FinAccount,
  FinCategory,
  FinCounterparty,
  FinInvoice,
  FinInvoicePayment,
  FinMilestone,
  FinProject,
  FinRecurringRule,
  FinSettings,
  FinTransaction,
} from "@/lib/fin/types";

type Db = SessionContext["supabase"];

export async function loadSettings(db: Db): Promise<Pick<FinSettings, "enabled_currencies" | "default_kdv_bp">> {
  const { data } = await selectOrThrow(
    db.from("fin_settings").select("enabled_currencies, default_kdv_bp").maybeSingle(),
    "fin_settings"
  );
  return {
    enabled_currencies: (data?.enabled_currencies as string[] | undefined) ?? ["TRY", "USD", "EUR"],
    default_kdv_bp: (data?.default_kdv_bp as number | undefined) ?? 2000,
  };
}

/** Latest cached TCMB forex-buying rate per currency (decimal strings). */
export async function loadLatestRates(db: Db): Promise<Record<string, string>> {
  const rows = await rowsOrThrow(
    db
      .from("fin_fx_rates")
      .select("rate_date, currency, forex_buying")
      .not("forex_buying", "is", null)
      .order("rate_date", { ascending: false })
      .limit(60),
    "fin_fx_rates"
  );
  const out: Record<string, string> = {};
  for (const r of rows as { currency: string; forex_buying: string }[]) {
    if (!(r.currency in out)) out[r.currency] = String(r.forex_buying);
  }
  return out;
}

export const loadCounterparties = (db: Db) =>
  rowsOrThrow(db.from("fin_counterparties").select("*").order("name"), "fin_counterparties") as Promise<
    FinCounterparty[]
  >;

export const loadProjects = (db: Db) =>
  rowsOrThrow(db.from("fin_projects").select("*").order("created_at", { ascending: false }), "fin_projects") as Promise<
    FinProject[]
  >;

export const loadInvoices = (db: Db) =>
  allRowsOrThrow(
    (from, to) =>
      db
        .from("fin_invoices")
        .select("*", { count: "exact" })
        .order("issue_date", { ascending: false })
        .order("id")
        .range(from, to),
    "fin_invoices"
  ) as Promise<FinInvoice[]>;

export const loadPayments = (db: Db) =>
  allRowsOrThrow(
    (from, to) =>
      db
        .from("fin_invoice_payments")
        .select("*", { count: "exact" })
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    "fin_invoice_payments"
  ) as Promise<FinInvoicePayment[]>;

/** Posted rows only (PLAN 5a), the ones tagged to a project or a counterparty. */
export const loadTaggedTransactions = (db: Db) =>
  allRowsOrThrow(
    (from, to) =>
      db
        .from("fin_transactions")
        .select("*", { count: "exact" })
        .eq("status", "posted")
        .or("fin_project_id.not.is.null,counterparty_id.not.is.null")
        .order("occurred_on", { ascending: false })
        .order("id")
        .range(from, to),
    "fin_transactions (tagged)"
  ) as Promise<FinTransaction[]>;

export const loadCategories = (db: Db) =>
  rowsOrThrow(db.from("fin_categories").select("*").order("sort_order"), "fin_categories") as Promise<
    FinCategory[]
  >;

export const loadAccounts = (db: Db) =>
  rowsOrThrow(db.from("fin_accounts").select("*").order("name"), "fin_accounts") as Promise<FinAccount[]>;

export const loadMilestones = (db: Db, projectId?: string) => {
  let q = db.from("fin_milestones").select("*").order("sort_order").order("created_at");
  if (projectId) q = q.eq("fin_project_id", projectId);
  return rowsOrThrow(q, "fin_milestones") as Promise<FinMilestone[]>;
};

export const loadRecurringRules = (db: Db) =>
  rowsOrThrow(
    db.from("fin_recurring_rules").select("*").order("next_date"),
    "fin_recurring_rules"
  ) as Promise<FinRecurringRule[]>;

export function nameMap(rows: { id: string; name: string }[]): Record<string, string> {
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}
