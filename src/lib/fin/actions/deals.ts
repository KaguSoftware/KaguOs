"use server";

import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/action-result";
import { createDealSchema, updateDealStageSchema } from "@/lib/fin/schemas";
import { createDeal, updateDealStage } from "@/lib/fin/service";
import { DEAL_STAGES, type DealStage, type PaymentScheduleEntry } from "@/lib/fin/types";
import { financeWrite } from "@/lib/actions/guards";
import { minorOrNull, text } from "@/lib/form-data";

/*
 * Deal writes. Create and stage moves go through the shared write service (the
 * same one the MCP tools use, so a "won" deal converts to a project + milestones
 * identically from both). Editing a deal's own descriptive fields is a plain
 * RLS update: deals are mutable, only the stage transition has side effects.
 */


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
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const schedule = parseSchedule(text(formData, "payment_schedule"));
  if (typeof schedule === "string") return fail(schedule);

  const stageRaw = text(formData, "stage") as DealStage;
  const parsed = createDealSchema.safeParse({
    counterparty_id: text(formData, "counterparty_id") || undefined,
    counterparty_name: text(formData, "counterparty_name") || undefined,
    title: text(formData, "title") || "Untitled deal",
    amount_minor: minorOrNull(text(formData, "amount_minor")) ?? undefined,
    currency: text(formData, "currency") || undefined,
    probability: probability(text(formData, "probability")),
    expected_close_date: text(formData, "expected_close_date") || undefined,
    payment_schedule: schedule,
    stage: DEAL_STAGES.includes(stageRaw) ? stageRaw : "lead",
    notes: text(formData, "notes") || undefined,
  });
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Check the deal's fields.");
  }

  const result = await createDeal(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    parsed.data,
    { confirm: true }
  );
  if (!result.ok) return fail(result.error);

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
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const id = text(formData, "id");
  if (!id) return fail("Missing deal id.");
  const schedule = parseSchedule(text(formData, "payment_schedule"));
  if (typeof schedule === "string") return fail(schedule);

  const { error } = await ctx.supabase
    .from("fin_deals")
    .update({
      title: text(formData, "title") || "Untitled deal",
      counterparty_id: text(formData, "counterparty_id") || null,
      amount_minor: minorOrNull(text(formData, "amount_minor")),
      currency: text(formData, "currency") || null,
      probability: probability(text(formData, "probability")),
      expected_close_date: text(formData, "expected_close_date") || null,
      payment_schedule: schedule,
      notes: text(formData, "notes") || null,
      updated_by: ctx.userId,
      source: "ui",
    })
    .eq("id", id);
  if (error) return fail(error);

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
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const parsed = updateDealStageSchema.safeParse({
    deal_id: dealId,
    stage,
    convert_to_project: stage === "won" ? true : undefined,
  });
  if (!parsed.success) return fail("That move isn't valid.");

  const result = await updateDealStage(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    parsed.data,
    { confirm: true }
  );
  if (!result.ok) return fail(result.error);

  revalidatePath("/finance/pipeline");
  revalidatePath("/finance/projects");
  return {
    ok: true,
    message: stage === "won" ? "Deal won. A project was created." : "Deal moved.",
  };
}
