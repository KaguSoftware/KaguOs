import type { Row } from "@/lib/db-row";

/**
 * Finance v2 row types — one per `fin_*` table in 0091_finance_v2.sql.
 *
 * Money is ALWAYS integer minor units (kuruş / cents) in a field ending
 * `_minor`, paired with a 3-letter currency. Rates are decimal STRINGS (they
 * come back from numeric(18,6) and are multiplied with BigInt, never parsed to
 * a float). Percentages are basis points (`_bp`, 2000 = 20%).
 * See docs/finance-v2/PLAN.md §2–3.
 */

export type WriteSource = "ui" | "mcp" | "import" | "recurring" | "migration" | "system";

/** Columns every business table carries. */
export type FinStamp = {
  id: string;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
  source: WriteSource;
};

export const FIN_BASE_CURRENCY = "TRY";
export const FIN_DEFAULT_CURRENCIES = ["TRY", "USD", "EUR"] as const;

export type FxSource = "identity" | "tcmb" | "tcmb_stale" | "manual" | "legacy_manual" | "missing";

export type FinMember = Row<"fin_members", { role: "owner" }>;

export type ReminderSettings = {
  kdv: { enabled: boolean; day: number };
  gecici: { enabled: boolean; day: number };
  income_tax: { enabled: boolean; month: number; day: number };
};

export type FinSettings = Row<"fin_settings", { singleton: true; reminders: ReminderSettings; source: WriteSource }>;

export type AccountKind = "bank" | "cash" | "provider" | "card" | "other";
export const ACCOUNT_KINDS: AccountKind[] = ["bank", "cash", "provider", "card", "other"];

export type FinAccount = Row<"fin_accounts">;

export type CategoryKind = "income" | "expense" | "transfer" | "equity";

/** What an expense category is for. A child with none takes its parent's (lib/fin/groups.ts). */
export type ExpenseGroup = "company_fee" | "subscription" | "other";
export type FinCategory = Row<"fin_categories", { expense_group?: ExpenseGroup | null }>;

export type CounterpartyType = "client" | "vendor" | "both";

export type FinCounterparty = Row<"fin_counterparties">;

export type ProjectStatus = "active" | "paused" | "done" | "cancelled";
export type BillingModel = "fixed" | "milestone" | "retainer" | "hourly";

export type FinProject = Row<"fin_projects", { payout_basis?: PayoutBasis }>;

export type PayoutBasis = "revenue" | "profit";

/** One person's cut of one project (0096), separate from the company-wide split. */
export type FinProjectShare = Row<"fin_project_shares">;

export type MilestoneStatus = "planned" | "invoiced" | "paid";

export type FinMilestone = Row<"fin_milestones">;

export type InvoiceStatus = "draft" | "sent" | "partially_paid" | "paid" | "overdue" | "void";
export const INVOICE_STATUSES: InvoiceStatus[] = [
  "draft", "sent", "partially_paid", "paid", "overdue", "void",
];

export type FinInvoice = Row<"fin_invoices", { fx_rate: string | null }>;

export type Direction = "in" | "out" | "transfer";
export type TransactionStatus = "pending" | "posted" | "void";

export type FinTransaction = Row<"fin_transactions", {
    fx_rate: string | null;
    // Migration 0095 import fields. Optional so fixtures built before it still type-check.
    receipt_number?: string | null;
    invoice_number?: string | null;
    payment_method?: string | null;
    notes?: string | null;
  }>;

export type FinInvoicePayment = Row<"fin_invoice_payments", { invoice_fx_rate: string | null; payment_fx_rate: string | null }>;

export type RecurringInterval = "monthly" | "yearly" | "custom";

export type FinRecurringRule = Row<"fin_recurring_rules">;

export type DealStage = "lead" | "proposal" | "negotiation" | "won" | "lost";
export const DEAL_STAGES: DealStage[] = ["lead", "proposal", "negotiation", "won", "lost"];

export type PaymentScheduleEntry = { date: string; amount_minor: number };

export type FinDeal = Row<"fin_deals", { payment_schedule: PaymentScheduleEntry[] }>;

export type FinPartner = Row<"fin_partners">;

/**
 * `project_payout` is money paid to a person for their share of one project
 * (fin_project_id set). It is kept out of the company-wide partner balance.
 */
export type PartnerEntryKind = "capital_in" | "draw" | "profit_allocation" | "adjustment" | "project_payout";

export type FinPartnerLedgerEntry = Row<"fin_partner_ledger", { fin_project_id?: string | null }>;

export type ReserveEntryKind = "auto_income" | "auto_reversal" | "release" | "manual";

export type FinTaxReserveEntry = Row<"fin_tax_reserve_ledger">;

export type FinFxRate = Row<"fin_fx_rates", { forex_buying: string | null; forex_selling: string | null }>;

export type FinAuditEntry = Row<"fin_audit_log", { old: Record<string, unknown> | null; new: Record<string, unknown> | null }>;

export type ApiScope = "finance:read" | "finance:write" | "platform:read" | "platform:write" | "secrets:read";
export const API_SCOPES: ApiScope[] = ["finance:read", "finance:write", "platform:read", "platform:write", "secrets:read"];

/**
 * Columns:
 * key_hash: Never sent to the browser — select it only in lib/fin/api-keys.ts.
 */
export type FinApiKey = Row<"fin_api_keys", { key_hash?: string }>;
