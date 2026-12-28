export type TransactionType = "income" | "expense";

export type Currency = "TRY" | "USD" | "EUR";

/** 'pending' = recorded but not settled (invoice sent, bill due); 'paid' = done. */
export type TransactionStatus = "pending" | "paid";

export type Transaction = {
  id: string;
  type: TransactionType;
  amount: number;
  currency: Currency;
  status: TransactionStatus;
  occurred_on: string;
  client: string | null;
  project_id: string | null;
  /**
   * The section lens (0069). 'marketing' rows also render in the marketing
   * Budget views; null is the ordinary company ledger row. Same table either
   * way — one source of truth, two lenses.
   */
  category: "marketing" | null;
  /** Which client the money was spent for. Null = general marketing spend. */
  marketing_client_id: string | null;
  /** The campaign this money served, when it served one. */
  campaign_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type RecurringCadence = "monthly" | "yearly";

export type RecurringItem = {
  id: string;
  type: TransactionType;
  name: string;
  counterparty: string | null;
  amount: number;
  currency: Currency;
  cadence: RecurringCadence;
  /** Day of month the charge lands (1–31). Null = the day it started. */
  billing_day: number | null;
  started_on: string;
  canceled_on: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type FxRate = {
  currency: "USD" | "EUR";
  rate_to_try: number;
  updated_by: string | null;
  updated_at: string;
};

export type ContractStatus = "draft" | "active" | "expired" | "terminated";

export type Contract = {
  id: string;
  title: string;
  client: string;
  starts_on: string | null;
  ends_on: string | null;
  status: ContractStatus;
  notes: string | null;
  file_path: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
