"use server";

import { revalidatePath } from "next/cache";
import { selectOrThrow } from "@/lib/data/query";
import { type SessionContext } from "@/lib/data/session";
import { fail, type ActionResult } from "@/lib/action-result";
import { sectionAdmin } from "@/lib/actions/guards";
import { text, textOrNull } from "@/lib/form-data";
import { type SprintResult } from "@/lib/actions/learn/sprints";

/**
 * The slot after a sprint's last goal or stage. Read here, not sent by the
 * client: deleting leaves gaps, so a list's length can point into its middle.
 */
async function nextSortOrder(
  supabase: SessionContext["supabase"],
  table: "sprint_goals" | "sprint_stages",
  sprintId: string
): Promise<number> {
  const { data } = await selectOrThrow(
    supabase
      .from(table)
      .select("sort_order")
      .eq("sprint_id", sprintId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle(),
    table
  );
  return data ? data.sort_order + 1 : 0;
}

/** Add one or many goals at once (one per line). Batch is the default flow. */
export async function addGoals(
  sprintId: string,
  titles: string[]
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;
  if (!sprintId) return fail("Missing sprint id.");

  const clean = titles.map((t) => t.trim().slice(0, 200)).filter(Boolean);
  if (clean.length === 0) return fail("Write at least one goal.");

  const start = await nextSortOrder(ctx.supabase, "sprint_goals", sprintId);
  const rows = clean.map((title, i) => ({
    sprint_id: sprintId,
    title,
    sort_order: start + i,
  }));

  const { error } = await ctx.supabase.from("sprint_goals").insert(rows);
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return {
    ok: true,
    message: rows.length === 1 ? "Goal added." : `${rows.length} goals added.`,
  };
}

/**
 * Rename in place, and optionally reword the line under it. A blank title keeps
 * the old one (no required fields); `detail` left undefined is untouched, while
 * an empty string clears it — the two are different intents.
 */
export async function updateGoal(
  goalId: string,
  sprintId: string,
  title: string,
  detail?: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const next = title.trim().slice(0, 200);
  const fields: { title?: string; detail?: string | null } = {};
  if (next) fields.title = next;
  if (detail !== undefined) fields.detail = detail.trim().slice(0, 600) || null;
  if (Object.keys(fields).length === 0) return { ok: true, message: "Kept the old title." };

  const { error } = await ctx.supabase
    .from("sprint_goals")
    .update(fields)
    .eq("id", goalId);
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: fields.title ? "Goal renamed." : "Goal saved." };
}

/** Persist a full ordering — parallel updates, one wave. */
export async function reorderGoals(
  sprintId: string,
  orderedIds: string[]
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;
  if (orderedIds.length === 0) return { ok: true, message: "Nothing to order." };

  const results = await Promise.all(
    orderedIds.map((id, i) =>
      ctx.supabase
        .from("sprint_goals")
        .update({ sort_order: i })
        .eq("id", id)
        .eq("sprint_id", sprintId)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return fail(failed.error.message);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Order saved." };
}

export async function removeGoal(goalId: string, sprintId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const { error } = await ctx.supabase.from("sprint_goals").delete().eq("id", goalId);
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Goal removed." };
}

/* ---------------------------------------------------------------- stages -- */

export type StageDraft = {
  title: string;
  summary: string;
  /** The paragraphs behind the summary. */
  detail: string;
  proof: string;
  /** The proof at length — what to actually do. */
  proof_brief: string;
  /** What to hand in, in the imperative. */
  proof_submit: string;
  kind: "stage" | "capstone";
  day_from: number | null;
  day_to: number | null;
  hours_low: number | null;
  hours_high: number | null;
};

function stageFields(draft: Partial<StageDraft>) {
  const clampDay = (n: number | null | undefined) =>
    n == null || !Number.isFinite(n) || n < 1 ? null : Math.min(365, Math.round(n));
  const clampHours = (n: number | null | undefined) =>
    n == null || !Number.isFinite(n) || n < 0 ? null : Math.min(999, Math.round(n));

  const dayFrom = clampDay(draft.day_from);
  let dayTo = clampDay(draft.day_to);
  if (dayFrom !== null && dayTo !== null && dayTo < dayFrom) dayTo = dayFrom;
  const hoursLow = clampHours(draft.hours_low);
  let hoursHigh = clampHours(draft.hours_high);
  if (hoursLow !== null && hoursHigh !== null && hoursHigh < hoursLow) {
    hoursHigh = hoursLow;
  }

  return {
    // No required fields, same as sprints: a blank stage is still a stage.
    title: (draft.title ?? "").trim().slice(0, 120) || "Untitled stage",
    summary: (draft.summary ?? "").trim().slice(0, 600) || null,
    detail: (draft.detail ?? "").trim().slice(0, 4000) || null,
    proof: (draft.proof ?? "").trim().slice(0, 400) || null,
    proof_brief: (draft.proof_brief ?? "").trim().slice(0, 2000) || null,
    proof_submit: (draft.proof_submit ?? "").trim().slice(0, 600) || null,
    kind: draft.kind === "capstone" ? "capstone" : "stage",
    day_from: dayFrom,
    day_to: dayTo,
    hours_low: hoursLow,
    hours_high: hoursHigh,
  };
}

export async function addStage(
  sprintId: string,
  draft: Partial<StageDraft>
): Promise<SprintResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;
  if (!sprintId) return fail("Missing sprint id.");

  const sortOrder = await nextSortOrder(ctx.supabase, "sprint_stages", sprintId);
  const { data, error } = await ctx.supabase
    .from("sprint_stages")
    .insert({ sprint_id: sprintId, ...stageFields(draft), sort_order: sortOrder })
    .select("id")
    .single();
  if (error || !data) return fail(error?.message ?? "Failed.");

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, id: data.id, message: "Stage added." };
}

export async function updateStage(
  stageId: string,
  sprintId: string,
  draft: Partial<StageDraft>
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("sprint_stages")
    .update(stageFields(draft))
    .eq("id", stageId)
    .eq("sprint_id", sprintId);
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Stage saved." };
}

/** Goals cascade with the stage — the delete confirm says so. */
export async function removeStage(
  stageId: string,
  sprintId: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("sprint_stages")
    .delete()
    .eq("id", stageId)
    .eq("sprint_id", sprintId);
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Stage removed." };
}

export async function reorderStages(
  sprintId: string,
  orderedIds: string[]
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;
  if (orderedIds.length === 0) return { ok: true, message: "Nothing to order." };

  const results = await Promise.all(
    orderedIds.map((id, i) =>
      ctx.supabase
        .from("sprint_stages")
        .update({ sort_order: i })
        .eq("id", id)
        .eq("sprint_id", sprintId)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return fail(failed.error.message);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Order saved." };
}

/** Move a goal between stages (null = unstaged) and/or flag it as the proof. */
export async function setGoalStage(
  goalId: string,
  sprintId: string,
  stageId: string | null,
  isProof = false
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  // One proof per stage is a unique index — clear the incumbent first so
  // promoting a different goal reads as a move, not an error.
  if (isProof && stageId) {
    const { error: clearError } = await ctx.supabase
      .from("sprint_goals")
      .update({ is_proof: false })
      .eq("stage_id", stageId)
      .eq("is_proof", true)
      .neq("id", goalId);
    if (clearError) return fail(clearError);
  }

  const { error } = await ctx.supabase
    .from("sprint_goals")
    .update({ stage_id: stageId, is_proof: isProof && stageId !== null })
    .eq("id", goalId)
    .eq("sprint_id", sprintId);
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Goal moved." };
}

/** Link and/or uploaded file (file is uploaded client-side to the `learn` bucket first). */
export async function addResource(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;
  const sprintId = text(formData, "sprint_id");
  const title =
    text(formData, "title").slice(0, 200) || "Untitled resource";
  let url = text(formData, "url");
  const filePath = textOrNull(formData, "file_path");

  if (!sprintId) return fail("Missing sprint id.");
  if (url && !/^https?:\/\//.test(url)) url = `https://${url}`;

  const { error } = await ctx.supabase
    .from("sprint_resources")
    .insert({ sprint_id: sprintId, title, url: url || null, file_path: filePath });
  if (error) return fail(error);

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Resource added." };
}

export async function removeResource(
  resourceId: string,
  sprintId: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const { data: resource } = await ctx.supabase
    .from("sprint_resources")
    .select("file_path")
    .eq("id", resourceId)
    .maybeSingle();

  const { error } = await ctx.supabase
    .from("sprint_resources")
    .delete()
    .eq("id", resourceId);
  if (error) return fail(error);

  if (resource?.file_path) {
    await ctx.supabase.storage.from("learn").remove([resource.file_path]);
  }

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Resource removed." };
}

/* ------------------------------------------------------------------- proof --
 *
 * A stage's gate is handed in, not ticked (0061). Everything below is that one
 * idea: the learner sends text and/or a file, which clears the stage; an admin
 * reads it afterwards and says whether it holds.
 */

/** Replace a stage's acceptance criteria wholesale — they carry no per-person state. */
export async function setStageCriteria(
  stageId: string,
  sprintId: string,
  lines: string[]
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const rows = lines
    .map((line) => line.trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, 12)
    .map((body, i) => ({ stage_id: stageId, body, sort_order: i }));

  const { error: wipeError } = await ctx.supabase
    .from("sprint_proof_criteria")
    .delete()
    .eq("stage_id", stageId);
  if (wipeError) return fail(wipeError);

  if (rows.length > 0) {
    const { error } = await ctx.supabase.from("sprint_proof_criteria").insert(rows);
    if (error) return fail(error);
  }

  revalidatePath(`/learn/${sprintId}`);
  return {
    ok: true,
    message: rows.length === 0 ? "Acceptance cleared." : `${rows.length} conditions saved.`,
  };
}
