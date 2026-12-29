import type { SupabaseClient } from "@supabase/supabase-js";

const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The ledger's filters as they arrive in the URL. Anything malformed reads as unset. */
export function parseTransactionFilters(get: (key: string) => string) {
  const match = (key: string, re: RegExp) => (re.test(get(key)) ? get(key) : "");
  return {
    from: match("from", DATE),
    to: match("to", DATE),
    account: match("account", UUID),
    category: match("category", UUID),
    counterparty: match("counterparty", UUID),
    project: match("project", UUID),
    currency: match("currency", /^[A-Z]{3}$/),
    status: match("status", /^(posted|pending|void)$/),
  };
}

export type TransactionFilterValues = ReturnType<typeof parseTransactionFilters>;

/** The filtered ledger, unordered and unpaged. Voided rows only show when asked for. */
export function filteredTransactions(db: SupabaseClient, f: TransactionFilterValues) {
  let query = db.from("fin_transactions").select("*", { count: "exact" });
  if (f.from) query = query.gte("occurred_on", f.from);
  if (f.to) query = query.lte("occurred_on", f.to);
  if (f.account) query = query.or(`account_id.eq.${f.account},counter_account_id.eq.${f.account}`);
  if (f.category) query = query.eq("category_id", f.category);
  if (f.counterparty) query = query.eq("counterparty_id", f.counterparty);
  if (f.project) query = query.eq("fin_project_id", f.project);
  if (f.currency) query = query.eq("currency", f.currency);
  return f.status ? query.eq("status", f.status) : query.neq("status", "void");
}
