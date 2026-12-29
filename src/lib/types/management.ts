import type { Row } from "@/lib/db-row";

export type TransactionType = Transaction["type"];

export type Currency = Transaction["currency"];

/** 'pending' = recorded but not settled (invoice sent, bill due); 'paid' = done. */
export type TransactionStatus = Transaction["status"];

/**
 * Columns:
 * category: The section lens (0069). 'marketing' rows also render in the marketing Budget
 *   views; null is the ordinary company ledger row. Same table either way — one source of truth,
 *   two lenses.
 * marketing_client_id: Which client the money was spent for. Null = general marketing spend.
 * campaign_id: The campaign this money served, when it served one.
 */
export type Transaction = Row<"transactions", { category: "marketing" | null }>;

export type FxRate = Row<"fx_rates">;

export type ContractStatus = Contract["status"];

export type Contract = Row<"contracts">;
