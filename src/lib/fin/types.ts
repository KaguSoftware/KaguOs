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

export type FinMember = { user_id: string; role: "owner"; created_at: string };

export type ReminderSettings = {
  kdv: { enabled: boolean; day: number };
  gecici: { enabled: boolean; day: number };
  income_tax: { enabled: boolean; month: number; day: number };
};

export type FinSettings = FinStamp & {
  singleton: true;
  base_currency: string;
  enabled_currencies: string[];
  default_kdv_bp: number;
  tax_reserve_bp: number;
  fiscal_year_start_month: number;
  kdv_declared_through: string | null;
  reminders: ReminderSettings;
};

export type AccountKind = "bank" | "cash" | "provider" | "card" | "other";
export const ACCOUNT_KINDS: AccountKind[] = ["bank", "cash", "provider", "card", "other"];

export type FinAccount = FinStamp & {
  name: string;
  kind: AccountKind;
  currency: string;
  opening_balance_minor: number;
  opening_date: string | null;
  notes: string | null;
  archived_at: string | null;
};

export type CategoryKind = "income" | "expense" | "transfer" | "equity";

/** What an expense category is for. A child with none takes its parent's (lib/fin/groups.ts). */
export type ExpenseGroup = "company_fee" | "subscription" | "other";
export const EXPENSE_GROUPS: ExpenseGroup[] = ["company_fee", "subscription", "other"];

export type FinCategory = FinStamp & {
  name: string;
  kind: CategoryKind;
  parent_id: string | null;
  slug: string | null;
  sort_order: number;
  archived_at: string | null;
  /** Expense categories only; null = inherit from the parent, else "other". */
  expense_group?: ExpenseGroup | null;
};

export type CounterpartyType = "client" | "vendor" | "both";

export type FinCounterparty = FinStamp & {
  name: string;
  type: CounterpartyType;
  tax_id: string | null;
  email: string | null;
  default_currency: string | null;
  notes: string | null;
  client_id: string | null;
  archived_at: string | null;
};

export type ProjectStatus = "active" | "paused" | "done" | "cancelled";
export type BillingModel = "fixed" | "milestone" | "retainer" | "hourly";

export type FinProject = FinStamp & {
  name: string;
  counterparty_id: string | null;
  project_id: string | null;
  contract_value_minor: number | null;
  currency: string | null;
  start_date: string | null;
  end_date: string | null;
  status: ProjectStatus;
  billing_model: BillingModel;
  hours: number | null;
  notes: string | null;
  archived_at: string | null;
  /** What per-project shares are a cut of. Missing on databases before 0096: read as "revenue". */
  payout_basis?: PayoutBasis;
};

export type PayoutBasis = "revenue" | "profit";

/** One person's cut of one project (0096), separate from the company-wide split. */
export type FinProjectShare = FinStamp & {
  fin_project_id: string;
  partner_id: string;
  share_bp: number;
  active: boolean;
  notes: string | null;
};

export type MilestoneStatus = "planned" | "invoiced" | "paid";

export type FinMilestone = FinStamp & {
  fin_project_id: string;
  name: string;
  amount_minor: number | null;
  currency: string | null;
  due_date: string | null;
  status: MilestoneStatus;
  invoice_id: string | null;
  sort_order: number;
};

export type InvoiceStatus = "draft" | "sent" | "partially_paid" | "paid" | "overdue" | "void";
export const INVOICE_STATUSES: InvoiceStatus[] = [
  "draft", "sent", "partially_paid", "paid", "overdue", "void",
];

export type FinInvoice = FinStamp & {
  internal_number: string;
  official_number: string | null;
  counterparty_id: string | null;
  fin_project_id: string | null;
  issue_date: string;
  due_date: string | null;
  currency: string;
  net_minor: number;
  kdv_bp: number;
  kdv_minor: number;
  gross_minor: number;
  fx_rate: string | null;
  fx_rate_date: string | null;
  fx_source: FxSource | null;
  gross_try_minor: number | null;
  status: InvoiceStatus;
  notes: string | null;
  attachment_path: string | null;
  reverses_id: string | null;
};

export type Direction = "in" | "out" | "transfer";
export type TransactionStatus = "pending" | "posted" | "void";

export type FinTransaction = FinStamp & {
  occurred_on: string;
  direction: Direction;
  account_id: string | null;
  counter_account_id: string | null;
  amount_minor: number;
  currency: string;
  fx_rate: string | null;
  fx_rate_date: string | null;
  fx_source: FxSource | null;
  fx_override_reason: string | null;
  amount_try_minor: number | null;
  category_id: string | null;
  counterparty_id: string | null;
  fin_project_id: string | null;
  net_minor: number | null;
  kdv_bp: number | null;
  kdv_minor: number | null;
  description: string | null;
  attachment_path: string | null;
  status: TransactionStatus;
  reverses_id: string | null;
  recurring_rule_id: string | null;
  recurring_due_on: string | null;
  import_hash: string | null;
  legacy_transaction_id: string | null;
  // Migration 0095 import fields. Optional so fixtures built before it still type-check.
  receipt_number?: string | null;
  invoice_number?: string | null;
  payment_method?: string | null;
  notes?: string | null;
};

export type FinInvoicePayment = FinStamp & {
  invoice_id: string;
  transaction_id: string;
  amount_minor: number;
  invoice_fx_rate: string | null;
  payment_fx_rate: string | null;
  kur_farki_try_minor: number | null;
  status: "active" | "void";
};

export type RecurringInterval = "monthly" | "yearly" | "custom";

export type FinRecurringRule = FinStamp & {
  description: string;
  direction: "in" | "out";
  amount_minor: number;
  currency: string;
  interval: RecurringInterval;
  interval_months: number;
  anchor_day: number | null;
  next_date: string;
  end_date: string | null;
  category_id: string | null;
  account_id: string | null;
  counterparty_id: string | null;
  fin_project_id: string | null;
  kdv_bp: number | null;
  auto_post: boolean;
  active: boolean;
  notes: string | null;
  needs_verification: boolean;
  legacy_recurring_item_id: string | null;
};

export type DealStage = "lead" | "proposal" | "negotiation" | "won" | "lost";
export const DEAL_STAGES: DealStage[] = ["lead", "proposal", "negotiation", "won", "lost"];

export type PaymentScheduleEntry = { date: string; amount_minor: number };

export type FinDeal = FinStamp & {
  counterparty_id: string | null;
  title: string;
  amount_minor: number | null;
  currency: string | null;
  probability: number;
  expected_close_date: string | null;
  payment_schedule: PaymentScheduleEntry[];
  stage: DealStage;
  fin_project_id: string | null;
  notes: string | null;
};

export type FinPartner = FinStamp & {
  name: string;
  profile_id: string | null;
  profit_share_bp: number;
  active: boolean;
  notes: string | null;
};

/**
 * `project_payout` is money paid to a person for their share of one project
 * (fin_project_id set). It is kept out of the company-wide partner balance.
 */
export type PartnerEntryKind = "capital_in" | "draw" | "profit_allocation" | "adjustment" | "project_payout";

export type FinPartnerLedgerEntry = FinStamp & {
  partner_id: string;
  entry_date: string;
  kind: PartnerEntryKind;
  /** Signed TRY minor units: positive = the company owes this partner more. */
  amount_minor: number;
  period_start: string | null;
  period_end: string | null;
  transaction_id: string | null;
  note: string | null;
  status: "posted" | "void";
  reverses_id: string | null;
  /** Set only on project_payout rows (0096). */
  fin_project_id?: string | null;
};

export type ReserveEntryKind = "auto_income" | "auto_reversal" | "release" | "manual";

export type FinTaxReserveEntry = FinStamp & {
  entry_date: string;
  kind: ReserveEntryKind;
  /** Signed TRY minor units: positive = into the reserve. */
  amount_minor: number;
  transaction_id: string | null;
  note: string | null;
  status: "posted" | "void";
  reverses_id: string | null;
};

export type FinFxRate = {
  id: string;
  rate_date: string;
  currency: string;
  forex_buying: string | null;
  forex_selling: string | null;
  source: string;
  fetched_at: string;
};

export type FinAuditEntry = {
  id: number;
  table_name: string;
  row_id: string | null;
  action: "insert" | "update" | "delete";
  old: Record<string, unknown> | null;
  new: Record<string, unknown> | null;
  actor: string | null;
  source: string | null;
  at: string;
};

export type ApiScope = "finance:read" | "finance:write" | "platform:read" | "platform:write" | "secrets:read";
export const API_SCOPES: ApiScope[] = ["finance:read", "finance:write", "platform:read", "platform:write", "secrets:read"];

export type FinApiKey = {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  /** Never sent to the browser — select it only in lib/fin/api-keys.ts. */
  key_hash?: string;
  scopes: ApiScope[];
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};
