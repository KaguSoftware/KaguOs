import "server-only";
import type { SessionContext } from "@/lib/data/session";
import { fetchAll, loadLedger, type Ledger } from "@/lib/fin/queries";
import type { FinDeal } from "@/lib/fin/types";

/** Everything the overview and the report-style screens read, in one wave. */
export type LedgerSnapshot = Ledger & { deals: FinDeal[] };

/**
 * The ledger is read whole (paged past PostgREST's 1000-row cap) rather than
 * summarised in SQL: the pure read models in lib/fin/ are the one definition of
 * "balance", "burn" and "available cash", and the MCP tools use the same ones
 * on the same rows, so the page and Claude can never disagree.
 */
export async function loadLedgerSnapshot(ctx: SessionContext): Promise<LedgerSnapshot> {
  const [ledger, deals] = await Promise.all([
    loadLedger(ctx.supabase),
    fetchAll<FinDeal>(ctx.supabase, "fin_deals"),
  ]);
  return { ...ledger, deals };
}
