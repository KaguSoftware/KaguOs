import "server-only";
import { allRowsOrThrow } from "@/lib/data/query";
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
type Result<T> = { data: T[] | null; error: { code?: string; message: string } | null; count?: number | null };

const MISSING = new Set(["42P01", "42703", "PGRST200", "PGRST204", "PGRST205"]);

/** Paged (see allRowsOrThrow): `page` needs an exact count and a unique order. */
function soft<T>(page: (from: number, to: number) => PromiseLike<Result<T>>, label: string): Promise<T[]> {
  return allRowsOrThrow<T>(async (from, to) => {
    const res = await page(from, to);
    return res.error?.code && MISSING.has(res.error.code) ? { data: [], error: null, count: 0 } : res;
  }, `Could not load ${label}`);
}

const EXACT = { count: "exact" } as const;

export const loadShares = (db: Db, finProjectId?: string) =>
  soft<FinProjectShare>((from, to) => {
    const q = db.from("fin_project_shares").select("*", EXACT);
    return (finProjectId ? q.eq("fin_project_id", finProjectId) : q).order("id").range(from, to);
  }, "project shares");

export const loadPartners = (db: Db) =>
  soft<FinPartner>(
    (from, to) => db.from("fin_partners").select("*", EXACT).order("name").order("id").range(from, to),
    "people"
  );

export const loadProjectPayouts = (db: Db, finProjectId?: string) =>
  soft<FinPartnerLedgerEntry>((from, to) => {
    const q = db.from("fin_partner_ledger").select("*", EXACT).eq("kind", "project_payout");
    return (finProjectId ? q.eq("fin_project_id", finProjectId) : q)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);
  }, "payouts");

/** Payment plans and their payments for the given Kagu OS projects (the portal's rows). */
/** `null` = every project's schedule. */
export async function loadSchedules(db: Db, workProjectIds: string[] | null): Promise<{ plans: SchedulePlan[]; rows: ScheduleRow[] }> {
  if (workProjectIds && workProjectIds.length === 0) return { plans: [], rows: [] };
  const [plans, rows] = await Promise.all([
    soft<SchedulePlan>((from, to) => {
      const q = db.from("project_payment_plans").select("id, project_id, title, currency, status", EXACT);
      return (workProjectIds ? q.in("project_id", workProjectIds) : q).order("id").range(from, to);
    }, "payment plans"),
    soft<ScheduleRow>((from, to) => {
      const q = db
        .from("project_payment_installments")
        .select("id, plan_id, project_id, seq, label, amount, due_on, status, paid_on, fin_transaction_id", EXACT);
      return (workProjectIds ? q.in("project_id", workProjectIds) : q).order("id").range(from, to);
    }, "scheduled payments"),
  ]);
  return { plans, rows };
}
