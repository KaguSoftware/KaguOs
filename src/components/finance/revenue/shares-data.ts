import "server-only";
import type { SessionContext } from "@/lib/data/session";
import type { FinPartner, FinPartnerLedgerEntry, FinProjectShare } from "@/lib/fin/types";
import type { ScheduleRow, SchedulePlan } from "@/lib/fin/schedule";

/*
 * Loaders for per-project shares, payouts and the client schedule (0096).
 *
 * Each one reads as empty, instead of failing the page, when the database
 * does not have 0096 yet (missing table or column). Any other error throws.
 */

type Db = SessionContext["supabase"];
type Result<T> = { data: T[] | null; error: { code?: string; message: string } | null };

const MISSING = new Set(["42P01", "42703", "PGRST200", "PGRST204", "PGRST205"]);

async function soft<T>(query: PromiseLike<Result<T>>, label: string): Promise<T[]> {
  const { data, error } = await query;
  if (error) {
    if (error.code && MISSING.has(error.code)) return [];
    throw new Error(`Could not load ${label}: ${error.message}`);
  }
  return data ?? [];
}

export const loadShares = (db: Db, finProjectId?: string) =>
  soft<FinProjectShare>(
    finProjectId
      ? db.from("fin_project_shares").select("*").eq("fin_project_id", finProjectId)
      : db.from("fin_project_shares").select("*"),
    "project shares"
  );

export const loadPartners = (db: Db) =>
  soft<FinPartner>(db.from("fin_partners").select("*").order("name"), "people");

export const loadProjectPayouts = (db: Db, finProjectId?: string) =>
  soft<FinPartnerLedgerEntry>(
    (finProjectId
      ? db.from("fin_partner_ledger").select("*").eq("kind", "project_payout").eq("fin_project_id", finProjectId)
      : db.from("fin_partner_ledger").select("*").eq("kind", "project_payout")
    )
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false }),
    "payouts"
  );

/** Payment plans and their payments for the given Kagu OS projects (the portal's rows). */
/** `null` = every project's schedule. */
export async function loadSchedules(db: Db, workProjectIds: string[] | null): Promise<{ plans: SchedulePlan[]; rows: ScheduleRow[] }> {
  if (workProjectIds && workProjectIds.length === 0) return { plans: [], rows: [] };
  const plansQ = db.from("project_payment_plans").select("id, project_id, title, currency, status");
  const rowsQ = db
    .from("project_payment_installments")
    .select("id, plan_id, project_id, seq, label, amount, due_on, status, paid_on, fin_transaction_id");
  const [plans, rows] = await Promise.all([
    soft<SchedulePlan>(workProjectIds ? plansQ.in("project_id", workProjectIds) : plansQ, "payment plans"),
    soft<ScheduleRow>(workProjectIds ? rowsQ.in("project_id", workProjectIds) : rowsQ, "scheduled payments"),
  ]);
  return { plans, rows };
}
