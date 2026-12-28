"use server";

import { revalidatePath } from "next/cache";
import { canAccess } from "@/lib/data/session";
import { notifySection, notifyUser } from "@/lib/actions/notify";
import { MAX_TASKS_PER_BATCH, overflowNote } from "@/lib/debug-limits";
import { fail, type ActionResult } from "@/lib/action-result";
import type { DebugKind, DebugPriority, DebugState, DebugTask } from "@/lib/types";
import { sectionWrite } from "@/lib/actions/guards";
import { oneOf, text, textOrNull } from "@/lib/form-data";
import { STATES, PRIORITIES, KINDS, deleteWithImages } from "@/lib/actions/debug/shared";

export async function createTask(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  // No required fields (create-flow rule) — fall back so NOT NULL columns stay valid.
  const title =
    text(formData, "title").slice(0, 200) || "Untitled task";
  const description = text(formData, "description");
  const priority = oneOf(formData.get("priority"), PRIORITIES, "medium");
  const kind = oneOf(formData.get("kind"), KINDS, "fix");
  const projectId = textOrNull(formData, "project_id");
  const dueOn = textOrNull(formData, "due_on");
  // The soft suggestion is open to the whole WORK team (Parsa, 2026-07-23 —
  // was admin-only), still gated server-side, never trusting the form.
  const suggestedFor = canAccess(ctx, "work")
    ? textOrNull(formData, "suggested_for")
    : null;

  const { data: created, error } = await ctx.supabase
    .from("debug_tasks")
    .insert({
      title,
      description: description || null,
      priority,
      kind,
      project_id: projectId,
      due_on: dueOn,
      suggested_for: suggestedFor,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) return fail(error);

  // The new id rides back on the result so the create form can attach the
  // screenshots that were staged before the task existed. `ActionResult` carries
  // it as an optional field, so every other caller is unaffected.
  const newTaskId = created?.id as string | undefined;

  notifySection(ctx, "debug", {
    kind: "debug_task_new",
    title: `New task: ${title}`,
    href: "/debug",
  });

  // Tell the suggested person directly. notifyUser excludes the actor, so an
  // admin suggesting a task to themselves won't ping themselves.
  if (suggestedFor) {
    notifyUser(ctx, suggestedFor, {
      kind: "debug_suggested",
      title: `You were suggested for a task: ${title}`,
      href: "/debug",
    });
  }

  revalidatePath("/debug");
  return { ok: true, message: "Task posted.", id: newTaskId };
}

/**
 * Rapid batch insert for brainstorm dumps — N titles in ONE trip, default
 * priority, no per-task notifications. The batch-add bar fires a single
 * collapsed notification on session close via notifyDebugBatch, so a
 * 15-task brainstorm pings the team once, not 15 times.
 */
export async function quickAddTasks(
  titles: string[],
  projectId: string | null
): Promise<{
  ok: boolean;
  message: string;
  /** How many titles exceeded the batch cap and were NOT posted. */
  dropped?: number;
  tasks?: DebugTask[];
}> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  // Sanity cap per call — a paste, not an import pipeline. What gets dropped is
  // REPORTED, never silently truncated (see MAX_TASKS_PER_BATCH).
  const usable = titles.map((t) => t.trim().slice(0, 200)).filter(Boolean);
  const clean = usable.slice(0, MAX_TASKS_PER_BATCH);
  const dropped = usable.length - clean.length;
  if (clean.length === 0) return fail("Nothing to add.");

  const { data, error } = await ctx.supabase
    .from("debug_tasks")
    .insert(
      clean.map((title) => ({
        title,
        project_id: projectId || null,
        created_by: ctx.userId,
      }))
    )
    .select("*");
  if (error) return fail(error);

  revalidatePath("/debug");
  return {
    ok: true,
    message: dropped
      ? `Added ${clean.length} — ${overflowNote(dropped)}`
      : `Added ${clean.length}.`,
    dropped,
    tasks: (data ?? []) as DebugTask[],
  };
}

/**
 * File what an audit turned up: N new tasks, each pointing back at the audit
 * that found them.
 *
 * This is the payoff of the `audit` kind — the sweep's whole output is a list,
 * so recording it must be one action, not N trips through the create form.
 * The found tasks inherit the audit's board (they're about the same thing) and
 * default to 'fix'; priorities get set afterwards on the board like any task.
 */
export async function logAuditFindings(
  auditId: string,
  titles: string[]
): Promise<{
  ok: boolean;
  message: string;
  /** How many findings exceeded the batch cap and were NOT filed. */
  dropped?: number;
  tasks?: DebugTask[];
}> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  // Same sanity cap as quickAddTasks — a sweep, not an import. Reported, not
  // silent: an audit that quietly loses findings is worse than one that files none.
  const usable = titles.map((t) => t.trim().slice(0, 200)).filter(Boolean);
  const clean = usable.slice(0, MAX_TASKS_PER_BATCH);
  const dropped = usable.length - clean.length;
  if (clean.length === 0) return fail("Nothing to file.");

  // Inherit the audit's board so findings land beside the thing audited.
  const { data: audit, error: auditError } = await ctx.supabase
    .from("debug_tasks")
    .select("project_id, title")
    .eq("id", auditId)
    .maybeSingle();
  if (auditError) return fail(auditError);

  const { data, error } = await ctx.supabase
    .from("debug_tasks")
    .insert(
      clean.map((title) => ({
        title,
        kind: "fix" as const,
        project_id: audit?.project_id ?? null,
        found_by: auditId,
        created_by: ctx.userId,
      }))
    )
    .select("*");
  if (error) return fail(error);

  // One collapsed notification for the whole sweep, never one per finding.
  notifySection(ctx, "debug", {
    kind: "debug_task_new",
    title: `Audit found ${clean.length} thing${clean.length === 1 ? "" : "s"}${
      audit?.title ? `: ${audit.title}` : ""
    }`,
    href: "/debug",
  });

  revalidatePath("/debug");
  return {
    ok: true,
    message: dropped
      ? `Filed ${clean.length} — ${overflowNote(dropped)}`
      : `Filed ${clean.length}.`,
    dropped,
    tasks: (data ?? []) as DebugTask[],
  };
}

/**
 * The one collapsed notification for a batch-add session ("14 new tasks on
 * Pet App"). Called by the bar when it closes, with however many landed since
 * the last notify — never per task.
 */
export async function notifyDebugBatch(
  count: number,
  projectName?: string | null
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const n = Math.floor(count);
  if (!Number.isFinite(n) || n < 1) return null;

  notifySection(ctx, "debug", {
    kind: "debug_task_new",
    title: `${Math.min(n, 500)} new task${n === 1 ? "" : "s"}${
      projectName ? ` on ${projectName}` : ""
    }`,
    href: "/debug",
  });
  return null;
}

export async function setTaskState(
  taskId: string,
  state: DebugState
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;
  if (!STATES.includes(state)) return fail("Invalid state.");

  // Guarded ON THE ROW, claimTask-style: state is "how far along is the person
  // on it", so an unclaimed task has no state to report and the pills stay
  // locked until someone claims it. The filter simply doesn't match an
  // unclaimed row — zero rows back means "claim it first", no second trip to
  // ask why. Migration 0048 enforces the same rule in the database.
  const { data, error } = await ctx.supabase
    .from("debug_tasks")
    .update({ state })
    .eq("id", taskId)
    .not("assignee_id", "is", null)
    .select("id");
  if (error) return fail(error);
  if (!data || data.length === 0) {
    return fail("Claim the task first — state tracks whoever holds it.");
  }

  revalidatePath("/debug");
  revalidatePath("/"); // "Your tasks" on the dashboard
  return { ok: true, message: "State updated." };
}

/** Edit a task's title / description / priority / board (RLS restricts who can). */
export async function updateTask(
  taskId: string,
  fields: {
    title: string;
    description: string;
    priority: DebugPriority;
    kind?: DebugKind;
    due_on?: string | null;
    project_id?: string | null;
    /** Work-team soft suggestion; silently ignored for everyone else. */
    suggested_for?: string | null;
  }
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;
  const title = fields.title.trim().slice(0, 200);
  if (!title) return fail("A task needs a title.");
  const priority = oneOf(fields.priority, PRIORITIES, "medium");

  // The suggestion nudge is open to the work team — same gate as createTask.
  const maySuggest = fields.suggested_for !== undefined && canAccess(ctx, "work");
  const suggestedFor = maySuggest ? fields.suggested_for || null : null;
  // Read before the write: only a CHANGE of person is worth telling them about.
  const { data: before } = suggestedFor
    ? await ctx.supabase
        .from("debug_tasks")
        .select("suggested_for")
        .eq("id", taskId)
        .maybeSingle()
    : { data: null };

  const { data, error } = await ctx.supabase
    .from("debug_tasks")
    .update({
      title,
      description: fields.description.trim() || null,
      priority,
      ...(fields.kind !== undefined && KINDS.includes(fields.kind)
        ? { kind: fields.kind }
        : {}),
      // Only touch due_on / project_id when the caller included them —
      // undefined leaves them as they are ("" means clear → null).
      ...(fields.due_on !== undefined ? { due_on: fields.due_on || null } : {}),
      ...(fields.project_id !== undefined
        ? { project_id: fields.project_id || null }
        : {}),
      ...(maySuggest ? { suggested_for: suggestedFor } : {}),
    })
    .eq("id", taskId)
    .select("id");
  if (error) return fail(error);
  if (!data || data.length === 0) return fail("That task is gone.");

  if (suggestedFor && suggestedFor !== before?.suggested_for) {
    notifyUser(ctx, suggestedFor, {
      kind: "debug_suggested",
      title: `You were suggested for a task: ${title}`,
      href: "/debug",
    });
  }

  revalidatePath("/debug");
  return { ok: true, message: "Task updated." };
}

/** Claim for YOURSELF only — and only if still unclaimed (first click wins). */
export async function claimTask(taskId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const { data, error } = await ctx.supabase
    .from("debug_tasks")
    .update({ assignee_id: ctx.userId })
    .eq("id", taskId)
    .is("assignee_id", null)
    .select("id");
  if (error) return fail(error);
  if (!data || data.length === 0) {
    return fail("Someone claimed it first.");
  }

  revalidatePath("/debug");
  return { ok: true, message: "Claimed." };
}

/**
 * Release a claim. Yours only — admins may release anyone's.
 *
 * `claimTask` has always been careful (`.is("assignee_id", null)`, first click
 * wins); this was not, so any Debug member could free up a teammate's task.
 * Guarded on the ROW here, matching migration 0035's RLS policy: the query only
 * matches when the caller is the assignee, so a mismatch returns no rows rather
 * than silently succeeding.
 */
export async function unclaimTask(taskId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const query = ctx.supabase
    .from("debug_tasks")
    .update({ assignee_id: null })
    .eq("id", taskId);
  if (!ctx.isAdmin) query.eq("assignee_id", ctx.userId);

  const { data, error } = await query.select("id");
  if (error) return fail(error);
  if (!data || data.length === 0) {
    return fail("That task isn't yours to unclaim.");
  }

  revalidatePath("/debug");
  return { ok: true, message: "Unclaimed." };
}

export async function deleteTask(taskId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const { deleted, error } = await deleteWithImages(ctx.supabase, [taskId]);
  if (error) return fail(error);
  if (deleted === 0) return fail("Only whoever posted it, or an admin, can delete it.");

  revalidatePath("/debug");
  return { ok: true, message: "Task deleted." };
}
