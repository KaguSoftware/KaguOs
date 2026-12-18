/** Fixtures shared by the read-model tests (aging, metrics, forecast, overview, reports). */
import type {
  FinAccount, FinCategory, FinCounterparty, FinDeal, FinInvoice, FinInvoicePayment, FinProject,
  FinRecurringRule, FinSettings, FinTaxReserveEntry, FinTransaction,
} from "../types";

const stamp = { created_at: "2026-01-01T00:00:00Z", created_by: null, updated_at: "2026-01-01T00:00:00Z", updated_by: null, source: "ui" as const };

export const settings = (o: Partial<FinSettings> = {}): FinSettings => ({
  ...stamp, id: "s", singleton: true, base_currency: "TRY", enabled_currencies: ["TRY", "USD", "EUR"],
  default_kdv_bp: 2000, tax_reserve_bp: 2500, fiscal_year_start_month: 1, kdv_declared_through: null,
  reminders: { kdv: { enabled: false, day: 26 }, gecici: { enabled: false, day: 17 }, income_tax: { enabled: false, month: 3, day: 25 } },
  ...o,
});

export const account = (id: string, currency: string, opening: number, o: Partial<FinAccount> = {}): FinAccount => ({
  ...stamp, id, name: id, kind: "bank", currency, opening_balance_minor: opening, opening_date: null, notes: null, archived_at: null, ...o,
});

export const category = (id: string, name: string, kind: FinCategory["kind"]): FinCategory => ({
  ...stamp, id, name, kind, parent_id: null, slug: null, sort_order: 0, archived_at: null,
});

export const counterparty = (id: string, name: string): FinCounterparty => ({
  ...stamp, id, name, type: "client", tax_id: null, email: null, default_currency: null, notes: null, client_id: null, archived_at: null,
});

export const tx = (id: string, date: string, direction: FinTransaction["direction"], account_id: string | null, amount: number, o: Partial<FinTransaction> = {}): FinTransaction => ({
  ...stamp, id, occurred_on: date, direction, account_id, counter_account_id: null, amount_minor: amount, currency: "TRY",
  fx_rate: null, fx_rate_date: null, fx_source: null, fx_override_reason: null, amount_try_minor: amount, category_id: null,
  counterparty_id: null, fin_project_id: null, net_minor: null, kdv_bp: null, kdv_minor: null, description: null,
  attachment_path: null, status: "posted", reverses_id: null, recurring_rule_id: null, recurring_due_on: null,
  import_hash: null, legacy_transaction_id: null, ...o,
});

export const invoice = (id: string, gross: number, o: Partial<FinInvoice> = {}): FinInvoice => ({
  ...stamp, id, internal_number: `INV-${id}`, official_number: null, counterparty_id: null, fin_project_id: null,
  issue_date: "2026-12-01", due_date: null, currency: "TRY", net_minor: gross, kdv_bp: 0, kdv_minor: 0, gross_minor: gross,
  fx_rate: null, fx_rate_date: null, fx_source: null, gross_try_minor: gross, status: "sent", notes: null,
  attachment_path: null, reverses_id: null, ...o,
});

export const payment = (invoice_id: string, amount: number, o: Partial<FinInvoicePayment> = {}): FinInvoicePayment => ({
  ...stamp, id: `p-${invoice_id}-${amount}`, invoice_id, transaction_id: "t0", amount_minor: amount,
  invoice_fx_rate: null, payment_fx_rate: null, kur_farki_try_minor: null, status: "active", ...o,
});

export const rule = (o: Partial<FinRecurringRule> = {}): FinRecurringRule => ({
  ...stamp, id: "r", description: "Rule", direction: "out", amount_minor: 100000, currency: "TRY", interval: "monthly",
  interval_months: 1, anchor_day: null, next_date: "2026-12-20", end_date: null, category_id: null, account_id: null,
  counterparty_id: null, fin_project_id: null, kdv_bp: null, auto_post: false, active: true, notes: null,
  needs_verification: false, legacy_recurring_item_id: null, ...o,
});

export const deal = (o: Partial<FinDeal> = {}): FinDeal => ({
  ...stamp, id: "d", counterparty_id: null, title: "Deal", amount_minor: null, currency: "TRY", probability: 50,
  expected_close_date: null, payment_schedule: [], stage: "proposal", fin_project_id: null, notes: null, ...o,
});

export const project = (id: string, o: Partial<FinProject> = {}): FinProject => ({
  ...stamp, id, name: id, counterparty_id: null, project_id: null, contract_value_minor: null, currency: "TRY",
  start_date: null, end_date: null, status: "active", billing_model: "fixed", hours: null, notes: null, archived_at: null, ...o,
});

export const reserveEntry = (amount: number, status: "posted" | "void" = "posted"): FinTaxReserveEntry => ({
  ...stamp, id: `re-${amount}-${status}`, entry_date: "2026-12-01", kind: "manual", amount_minor: amount,
  transaction_id: null, note: null, status, reverses_id: null,
});

// ---------- the shared "ledger" scenario (today = 2026-12-16, USD = 30) ----------

export const CATS = [
  category("inc", "Income", "income"),
  category("exp", "Expenses", "expense"),
  category("draw", "Draw", "equity"),
  category("tr", "Transfer", "transfer"),
];
export const ACCOUNTS = [account("A1", "TRY", 1000000), account("A2", "USD", 100000)];
export const RATES = { USD: "30" };

export const TXS: FinTransaction[] = [
  tx("t1", "2026-12-05", "in", "A1", 120000, { category_id: "inc", kdv_bp: 2000, kdv_minor: 20000, net_minor: 100000, counterparty_id: "cp1", fin_project_id: "p1", description: 'Payment, "ACME"' }),
  tx("t2", "2026-12-07", "out", "A1", 60000, { category_id: "exp", kdv_bp: 2000, kdv_minor: 10000, net_minor: 50000 }),
  tx("t3", "2026-12-08", "in", "A1", 60000, { category_id: "exp", kdv_bp: 2000, kdv_minor: 10000, net_minor: 50000, reverses_id: "t2" }),
  tx("t4", "2026-12-09", "out", "A1", 40000, { category_id: "exp", kdv_bp: 1000, kdv_minor: 4000, net_minor: 36000, counterparty_id: "cp1", fin_project_id: "p1" }),
  tx("t5", "2026-11-10", "out", "A1", 90000, { category_id: "exp" }),
  tx("t6", "2026-10-10", "out", "A1", 30000, { category_id: "exp" }),
  tx("t7", "2026-09-10", "out", "A1", 60000, { category_id: "exp" }),
  tx("t8", "2026-12-10", "in", "A2", 50000, { currency: "USD", fx_rate: "30", fx_rate_date: "2026-12-10", fx_source: "tcmb", amount_try_minor: 1500000, category_id: "inc" }),
  tx("t9", "2026-12-11", "transfer", "A1", 30000, { counter_account_id: "A2", category_id: "tr" }),
  tx("t10", "2026-12-12", "out", "A1", 25000, { category_id: "draw" }),
  tx("t11", "2026-12-13", "out", "A1", 999999, { category_id: "exp", status: "pending" }),
  tx("t12", "2026-12-14", "out", "A1", 888888, { category_id: "exp", status: "void" }),
  tx("t13", "2026-11-20", "in", "A1", 12000, { category_id: "inc", kdv_bp: 2000, kdv_minor: 2000, net_minor: 10000 }),
];
