"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";
import { blockIfNotFinance } from "@/lib/fin/access";
import { allocateWithRetained, WHOLE_BP } from "@/lib/fin/partners";
import { pnlReport } from "@/lib/fin/reports";
import type {
  FinCategory,
  FinPartner,
  FinPartnerLedgerEntry,
  FinTransaction,
} from "@/lib/fin/types";

/*
 * Partner writes: capital in, draws, adjustments, profit-share edits and the
 * "allocate profit for period" flow. All are direct RLS writes with
 * source = 'ui' (fin_members only; the audit trigger records them).
 *
 * Ledger rows are immutable. A mistake is corrected by a NEW entry with
 * reverses_id pointing at the original: never an update, never a delete.
 *
 * Amounts in the ledger are signed TRY minor units: + = the company owes the
 * partner more (capital in, profit allocation), - = less (draw).
 */

const text = (v: FormDataEntryValue | null) => String(v ?? "").trim();
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function todayIstanbul(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

/** AmountInput submits integer minor units; anything else is refused. */
function positiveMinor(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** "2026-02" → { start: "2026-02-01", end: "2026-02-28" } (calendar-correct). */
function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

export async function addPartnerEntryAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const partnerId = text(formData.get("partner_id"));
  const kind = text(formData.get("kind"));
  if (!partnerId) return { ok: false, message: "Choose a partner." };
  if (kind !== "capital_in" && kind !== "draw" && kind !== "adjustment") {
    return { ok: false, message: "Choose what kind of entry this is." };
  }
  const minor = positiveMinor(text(formData.get("amount_minor")));
  if (minor === null) return { ok: false, message: "Amount must be a positive number." };

  // capital_in raises the balance, a draw lowers it; an adjustment says which way.
  let signed = minor;
  if (kind === "draw") signed = -minor;
  if (kind === "adjustment" && text(formData.get("direction")) === "decrease") signed = -minor;

  const date = text(formData.get("entry_date")) || todayIstanbul();
  if (!DATE.test(date)) return { ok: false, message: "That date isn't valid." };

  const { error } = await ctx.supabase.from("fin_partner_ledger").insert({
    partner_id: partnerId,
    entry_date: date,
    kind,
    amount_minor: signed,
    note: text(formData.get("note")) || null,
    status: "posted",
    source: "ui",
    created_by: ctx.userId,
    updated_by: ctx.userId,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/finance/partners");
  revalidatePath("/finance/reports");
  return { ok: true, message: "Entry recorded." };
}

/** Corrects an entry by writing its opposite. The original stays. */
export async function reversePartnerEntryAction(entryId: string): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const { data, error } = await ctx.supabase
    .from("fin_partner_ledger")
    .select("*")
    .eq("id", entryId)
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  const original = data as FinPartnerLedgerEntry | null;
  if (!original) return { ok: false, message: "Entry not found." };
  if (original.status !== "posted") return { ok: false, message: "That entry is void." };
  if (original.reverses_id) return { ok: false, message: "A reversal can't be reversed." };

  const { error: insertError } = await ctx.supabase.from("fin_partner_ledger").insert({
    partner_id: original.partner_id,
    entry_date: todayIstanbul(),
    kind: original.kind,
    amount_minor: -original.amount_minor,
    period_start: original.period_start,
    period_end: original.period_end,
    // A project payout's reversal stays on the same project (0096 check).
    ...(original.fin_project_id ? { fin_project_id: original.fin_project_id } : {}),
    note: `Reversal${original.note ? `: ${original.note}` : ""}`.slice(0, 500),
    status: "posted",
    reverses_id: original.id,
    source: "ui",
    created_by: ctx.userId,
    updated_by: ctx.userId,
  });
  if (insertError) {
    // reverses_id is unique: a second reversal is refused by the database.
    return {
      ok: false,
      message: insertError.code === "23505" ? "That entry was already reversed." : insertError.message,
    };
  }

  revalidatePath("/finance/partners");
  revalidatePath("/finance/reports");
  if (original.fin_project_id) {
    revalidatePath("/finance/payouts");
    revalidatePath(`/finance/projects/${original.fin_project_id}`);
  }
  return { ok: true, message: "Entry reversed." };
}

// ---------------------------------------------------------------------------
// Profit shares
// ---------------------------------------------------------------------------

export async function savePartnerSharesAction(
  shares: { id: string; share_bp: number }[]
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  if (shares.length === 0) return { ok: false, message: "No partners to save." };
  for (const s of shares) {
    if (!Number.isInteger(s.share_bp) || s.share_bp < 0 || s.share_bp > 10000) {
      return { ok: false, message: "Each share must be between 0% and 100%." };
    }
  }
  const total = shares.reduce((sum, s) => sum + s.share_bp, 0);
  // Partners hold UP TO 100%; whatever is left is retained by the company.
  if (total > WHOLE_BP) {
    return {
      ok: false,
      message: `Shares can total at most 100%. They total ${(total / 100).toFixed(2)}%.`,
    };
  }

  // Only active partners take a share, so the stored set must be the whole active set.
  const { data: active, error: activeError } = await ctx.supabase
    .from("fin_partners")
    .select("id, profit_share_bp")
    .eq("active", true);
  if (activeError) return { ok: false, message: activeError.message };
  const activeIds = new Set((active ?? []).map((p: { id: string }) => p.id));
  if (activeIds.size !== shares.length || shares.some((s) => !activeIds.has(s.id))) {
    return { ok: false, message: "The partner list changed. Reload and try again." };
  }

  // Lower shares first, then raise: the database refuses any moment where the
  // active shares would total more than 100%, and each update is its own write.
  const current = new Map((active ?? []).map((p: { id: string; profit_share_bp?: number }) => [p.id, p.profit_share_bp ?? 0]));
  const ordered = [...shares].sort((a, b) => (a.share_bp - (current.get(a.id) ?? 0)) - (b.share_bp - (current.get(b.id) ?? 0)));
  for (const s of ordered) {
    const { error } = await ctx.supabase
      .from("fin_partners")
      .update({ profit_share_bp: s.share_bp, updated_by: ctx.userId, source: "ui" })
      .eq("id", s.id);
    if (error) return { ok: false, message: error.message };
  }

  revalidatePath("/finance/partners");
  return { ok: true, message: "Profit shares saved." };
}

// ---------------------------------------------------------------------------
// Allocate profit for a period
// ---------------------------------------------------------------------------

export type AllocationPreview =
  | {
      ok: true;
      periodStart: string;
      periodEnd: string;
      profitMinor: number;
      split: { id: string; name: string; shareBp: number; amountMinor: number }[];
      /** What the company keeps: the profit share no partner holds. */
      retainedMinor: number;
      retainedBp: number;
      /** Set when this exact period already has live allocation entries. */
      alreadyAllocated: boolean;
      /** Set when nothing can be allocated (loss / zero), with the reason. */
      blocked: string | null;
    }
  | { ok: false; message: string };

async function computeAllocation(
  ctx: Awaited<ReturnType<typeof getSessionContext>>,
  fromMonth: string,
  toMonth: string
): Promise<AllocationPreview> {
  if (!MONTH.test(fromMonth) || !MONTH.test(toMonth) || fromMonth > toMonth) {
    return { ok: false, message: "Choose a valid period." };
  }
  const periodStart = `${fromMonth}-01`;
  const periodEnd = monthEnd(toMonth);

  const [txs, cats, partners, existing] = await Promise.all([
    ctx.supabase
      .from("fin_transactions")
      .select("*")
      .eq("status", "posted")
      .gte("occurred_on", periodStart)
      .lte("occurred_on", periodEnd)
      .limit(5000),
    ctx.supabase.from("fin_categories").select("*"),
    ctx.supabase.from("fin_partners").select("*").eq("active", true).order("name"),
    ctx.supabase
      .from("fin_partner_ledger")
      .select("*")
      .eq("kind", "profit_allocation")
      .eq("period_start", periodStart)
      .eq("period_end", periodEnd),
  ]);
  for (const r of [txs, cats, partners, existing]) {
    if (r.error) return { ok: false, message: r.error.message };
  }

  const people = (partners.data ?? []) as FinPartner[];
  if (people.length === 0) return { ok: false, message: "There are no active partners." };
  const shareTotal = people.reduce((s, p) => s + p.profit_share_bp, 0);
  if (shareTotal > WHOLE_BP) {
    return {
      ok: false,
      message: `Profit shares total ${(shareTotal / 100).toFixed(2)}%, more than 100%. Fix them first.`,
    };
  }

  const ledger = (existing.data ?? []) as FinPartnerLedgerEntry[];
  const reversed = new Set(ledger.filter((e) => e.reverses_id).map((e) => e.reverses_id));
  const alreadyAllocated = ledger.some(
    (e) => e.status === "posted" && !e.reverses_id && !reversed.has(e.id)
  );

  const report = pnlReport(
    (txs.data ?? []) as FinTransaction[],
    (cats.data ?? []) as FinCategory[],
    fromMonth,
    toMonth
  );
  const profitMinor = report.totals.profit;
  const blocked =
    profitMinor <= 0
      ? profitMinor === 0
        ? "There is no profit in this period."
        : "This period made a loss. There is nothing to allocate."
      : null;

  let amounts: { id: string; amountMinor: number }[];
  let retainedMinor = 0;
  try {
    if (blocked) {
      amounts = people.map((p) => ({ id: p.id, amountMinor: 0 }));
    } else {
      const r = allocateWithRetained(
        profitMinor,
        people.map((p) => ({ id: p.id, share_bp: p.profit_share_bp }))
      );
      amounts = r.partners;
      retainedMinor = r.retainedMinor;
    }
  } catch (e) {
    return { ok: false, message: e instanceof RangeError ? e.message : "Could not split the profit." };
  }
  const split = people.map((p) => ({
    id: p.id,
    name: p.name,
    shareBp: p.profit_share_bp,
    amountMinor: amounts.find((a) => a.id === p.id)?.amountMinor ?? 0,
  }));

  return {
    ok: true,
    periodStart,
    periodEnd,
    profitMinor,
    split,
    retainedMinor,
    retainedBp: WHOLE_BP - shareTotal,
    alreadyAllocated,
    blocked,
  };
}

/** Read-only: what allocating this period would write. */
export async function previewAllocationAction(
  fromMonth: string,
  toMonth: string
): Promise<AllocationPreview> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  return computeAllocation(await getSessionContext(), fromMonth, toMonth);
}

/**
 * Writes one profit_allocation entry per partner. The numbers are recomputed
 * here from the ledger, never taken from the client. Refuses a period that
 * already has live (non-reversed) allocations.
 */
export async function allocateProfitAction(
  fromMonth: string,
  toMonth: string
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const plan = await computeAllocation(ctx, fromMonth, toMonth);
  if (!plan.ok) return { ok: false, message: plan.message };
  if (plan.alreadyAllocated) {
    return {
      ok: false,
      message: "This period was already allocated. Reverse those entries first if it needs redoing.",
    };
  }
  if (plan.blocked) return { ok: false, message: plan.blocked };

  const { error } = await ctx.supabase.from("fin_partner_ledger").insert(
    plan.split
      .filter((s) => s.amountMinor !== 0)
      .map((s) => ({
        partner_id: s.id,
        entry_date: todayIstanbul(),
        kind: "profit_allocation",
        amount_minor: s.amountMinor,
        period_start: plan.periodStart,
        period_end: plan.periodEnd,
        note: `Profit allocation ${plan.periodStart} to ${plan.periodEnd}`,
        status: "posted",
        source: "ui",
        created_by: ctx.userId,
        updated_by: ctx.userId,
      }))
  );
  if (error) return { ok: false, message: error.message };

  revalidatePath("/finance/partners");
  revalidatePath("/finance/reports");
  return { ok: true, message: "Profit allocated." };
}
