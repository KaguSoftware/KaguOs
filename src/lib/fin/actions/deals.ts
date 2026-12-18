"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";
import { blockIfNotFinance } from "@/lib/fin/access";
import { createDealSchema, updateDealStageSchema } from "@/lib/fin/schemas";
import { createDeal, updateDealStage } from "@/lib/fin/service";
import { DEAL_STAGES, type DealStage, type PaymentScheduleEntry } from "@/lib/fin/types";

/*
 * Deal writes. Create and stage moves go through the shared write service (the
 * same one the MCP tools use, so a "won" deal converts to a project + milestones
 * identically from both). Editing a deal's own descriptive fields is a plain
 * RLS update: deals are mutable, only the stage transition has side effects.
 */

const text = (v: FormDataEntryValue | null) => String(v ?? "").trim();

/** An integer minor-unit string from AmountInput → a positive safe integer, else null. */
function minorOrNull(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : /^\d+$/.test(String(raw ?? "").trim()) ? Number(String(raw).trim()) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** The editor submits its rows as JSON `[{date, amount_minor}]`. */
function parseSchedule(raw: string): PaymentScheduleEntry[] | string {
  if (!raw) return [];
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {
    return "The payment schedule could not be read.";
  }
  if (!Array.isArray(rows)) return "The payment schedule could not be read.";
  const out: PaymentScheduleEntry[] = [];
  for (const row of rows as { date?: unknown; amount_minor?: unknown }[]) {
    const date = typeof row.date === "string" ? row.date : "";
    const amount = row.amount_minor == null ? "" : String(row.amount_minor).trim();
    // A fully blank row is the editor's spare row, not a mistake.
    if (!date && !amount) continue;
    const minor = minorOrNull(amount);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Every payment row needs a date.";
    if (minor === null) return "Every payment row needs an amount above zero.";
    out.push({ date, amount_minor: minor });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function probability(raw: string): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 50;
}

export async function createDealAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const schedule = parseSchedule(text(formData.get("payment_schedule")));
  if (typeof schedule === "string") return { ok: false, message: schedule };

  const stageRaw = text(formData.get("stage")) as DealStage;
  const parsed = createDealSchema.safeParse({
    counterparty_id: text(formData.get("counterparty_id")) || undefined,
    counterparty_name: text(formData.get("counterparty_name")) || undefined,
    title: text(formData.get("title")) || "Untitled deal",
    amount_minor: minorOrNull(text(formData.get("amount_minor"))) ?? undefined,
    currency: text(formData.get("currency")) || undefined,
    probability: probability(text(formData.get("probability"))),
    expected_close_date: text(formData.get("expected_close_date")) || undefined,
    payment_schedule: schedule,
    stage: DEAL_STAGES.includes(stageRaw) ? stageRaw : "lead",
    notes: text(formData.get("notes")) || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the deal's fields." };
  }

  const result = await createDeal(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    parsed.data,
    { confirm: true }
  );
  if (!result.ok) return { ok: false, message: result.error };

  revalidatePath("/finance/pipeline");
  return {
    ok: true,
    message: "Deal added.",
    id: result.preview ? undefined : result.ids[0],
  };
}

export async function updateDealAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const id = text(formData.get("id"));
  if (!id) return { ok: false, message: "Missing deal id." };
  const schedule = parseSchedule(text(formData.get("payment_schedule")));
  if (typeof schedule === "string") return { ok: false, message: schedule };

  const { error } = await ctx.supabase
    .from("fin_deals")
    .update({
      title: text(formData.get("title")) || "Untitled deal",
      counterparty_id: text(formData.get("counterparty_id")) || null,
      amount_minor: minorOrNull(text(formData.get("amount_minor"))),
      currency: text(formData.get("currency")) || null,
      probability: probability(text(formData.get("probability"))),
      expected_close_date: text(formData.get("expected_close_date")) || null,
      payment_schedule: schedule,
      notes: text(formData.get("notes")) || null,
      updated_by: ctx.userId,
      source: "ui",
    })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/finance/pipeline");
  revalidatePath(`/finance/pipeline/${id}`);
  return { ok: true, message: "Deal saved." };
}

/**
 * Moves a deal to another stage. Moving to "won" converts it to a project (and
 * milestones from its payment schedule) inside the service; the UI confirms
 * first because that creates records.
 */
export async function moveDealStageAction(
  dealId: string,
  stage: DealStage
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const parsed = updateDealStageSchema.safeParse({
    deal_id: dealId,
    stage,
    convert_to_project: stage === "won" ? true : undefined,
  });
  if (!parsed.success) return { ok: false, message: "That move isn't valid." };

  const result = await updateDealStage(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    parsed.data,
    { confirm: true }
  );
  if (!result.ok) return { ok: false, message: result.error };

  revalidatePath("/finance/pipeline");
  revalidatePath("/finance/projects");
  return {
    ok: true,
    message: stage === "won" ? "Deal won. A project was created." : "Deal moved.",
  };
}
