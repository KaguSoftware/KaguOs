"use server";

import { revalidatePath } from "next/cache";
import {
  blockIfReadOnly,
  canAccess,
  requireAdmin,
  requireSection,
  type SessionContext,
} from "@/lib/data/session";
import { notifySection, notifyUser } from "@/lib/actions/notify";
import { MAX_IMAGES_PER_TASK } from "@/lib/debug-images";
import { MAX_TASKS_PER_BATCH, overflowNote } from "@/lib/debug-limits";
import type { ActionResult } from "@/lib/actions/account";
import type { DebugKind, DebugPriority, DebugState, DebugTask } from "@/lib/types";

const STATES: DebugState[] = ["open", "in_progress", "done"];
const PRIORITIES: DebugPriority[] = ["low", "medium", "high", "urgent"];
const KINDS: DebugKind[] = ["fix", "feature", "audit"];

export async function createTask(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  // No required fields (create-flow rule) — fall back so NOT NULL columns stay valid.
  const title =
    String(formData.get("title") ?? "").trim().slice(0, 200) || "Untitled task";
  const description = String(formData.get("description") ?? "").trim();
  const rawPriority = String(formData.get("priority") ?? "medium") as DebugPriority;
  const priority = PRIORITIES.includes(rawPriority) ? rawPriority : "medium";
  const rawKind = String(formData.get("kind") ?? "fix") as DebugKind;
  const kind = KINDS.includes(rawKind) ? rawKind : "fix";
  const projectId = String(formData.get("project_id") ?? "").trim() || null;
  const dueOn = String(formData.get("due_on") ?? "").trim() || null;
  // The soft suggestion is open to the whole WORK team (Parsa, 2026-07-23 —
  // was admin-only), still gated server-side, never trusting the form.
  const suggestedFor = canAccess(ctx, "work")
    ? String(formData.get("suggested_for") ?? "").trim() || null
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
  if (error) return { ok: false, message: error.message };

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
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  // Sanity cap per call — a paste, not an import pipeline. What gets dropped is
  // REPORTED, never silently truncated (see MAX_TASKS_PER_BATCH).
  const usable = titles.map((t) => t.trim().slice(0, 200)).filter(Boolean);
  const clean = usable.slice(0, MAX_TASKS_PER_BATCH);
  const dropped = usable.length - clean.length;
  if (clean.length === 0) return { ok: false, message: "Nothing to add." };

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
  if (error) return { ok: false, message: error.message };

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
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  // Same sanity cap as quickAddTasks — a sweep, not an import. Reported, not
  // silent: an audit that quietly loses findings is worse than one that files none.
  const usable = titles.map((t) => t.trim().slice(0, 200)).filter(Boolean);
  const clean = usable.slice(0, MAX_TASKS_PER_BATCH);
  const dropped = usable.length - clean.length;
  if (clean.length === 0) return { ok: false, message: "Nothing to file." };

  // Inherit the audit's board so findings land beside the thing audited.
  const { data: audit } = await ctx.supabase
    .from("debug_tasks")
    .select("project_id, title")
    .eq("id", auditId)
    .single();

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
  if (error) return { ok: false, message: error.message };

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
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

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
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");
  if (!STATES.includes(state)) return { ok: false, message: "Invalid state." };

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
  if (error) return { ok: false, message: error.message };
  if (!data || data.length === 0) {
    return {
      ok: false,
      message: "Claim the task first — state tracks whoever holds it.",
    };
  }

  revalidatePath("/debug");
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
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");
  const title = fields.title.trim().slice(0, 200);
  if (!title) return { ok: false, message: "A task needs a title." };
  const priority = PRIORITIES.includes(fields.priority) ? fields.priority : "medium";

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
  if (error) return { ok: false, message: error.message };
  if (!data || data.length === 0) return { ok: false, message: "That task is gone." };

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

const MAX_NOTE_LEN = 2000;

/**
 * Add a note to a task — the append-only half of a task's story.
 *
 * `description` answers "what's wrong", is written by the reporter, and is
 * overwritten on every edit. This answers "what happened next", and each entry
 * keeps its author. Before this existed, a second person's findings replaced the
 * first person's, with nothing on the task saying who had written either.
 */
export async function addTaskNote(
  taskId: string,
  body: string
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const clean = body.trim().slice(0, MAX_NOTE_LEN);
  if (!clean) return { ok: false, message: "Write something first." };

  const { error } = await ctx.supabase
    .from("debug_task_notes")
    .insert({ task_id: taskId, body: clean, created_by: ctx.userId });
  if (error) return { ok: false, message: error.message };

  // Ping whoever is carrying the task — a note about work you're doing is the
  // one case worth a bell. notifyUser drops the actor, so writing on your own
  // task stays quiet.
  const { data: task } = await ctx.supabase
    .from("debug_tasks")
    .select("assignee_id, title")
    .eq("id", taskId)
    .maybeSingle();
  if (task?.assignee_id) {
    notifyUser(ctx, task.assignee_id, {
      kind: "debug_note",
      title: `${ctx.profile.full_name || "Someone"} noted on “${task.title}”`,
      href: "/debug",
    });
  }

  revalidatePath("/debug");
  return { ok: true, message: "Note added." };
}

/** Edit your OWN note. RLS refuses anyone else's, admins included. */
export async function editTaskNote(
  noteId: string,
  body: string
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const clean = body.trim().slice(0, MAX_NOTE_LEN);
  if (!clean) return { ok: false, message: "A note can't be empty." };

  const { error } = await ctx.supabase
    .from("debug_task_notes")
    .update({ body: clean })
    .eq("id", noteId);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/debug");
  return { ok: true, message: "Note updated." };
}

/** Delete a note — yours, or anyone's if you're an admin (RLS decides). */
export async function deleteTaskNote(noteId: string): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const { error } = await ctx.supabase
    .from("debug_task_notes")
    .delete()
    .eq("id", noteId);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/debug");
  return { ok: true, message: "Note deleted." };
}

/** Claim for YOURSELF only — and only if still unclaimed (first click wins). */
export async function claimTask(taskId: string): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const { data, error } = await ctx.supabase
    .from("debug_tasks")
    .update({ assignee_id: ctx.userId })
    .eq("id", taskId)
    .is("assignee_id", null)
    .select("id");
  if (error) return { ok: false, message: error.message };
  if (!data || data.length === 0) {
    return { ok: false, message: "Someone claimed it first." };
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
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const query = ctx.supabase
    .from("debug_tasks")
    .update({ assignee_id: null })
    .eq("id", taskId);
  if (!ctx.isAdmin) query.eq("assignee_id", ctx.userId);

  const { data, error } = await query.select("id");
  if (error) return { ok: false, message: error.message };
  if (!data || data.length === 0) {
    return { ok: false, message: "That task isn't yours to unclaim." };
  }

  revalidatePath("/debug");
  return { ok: true, message: "Unclaimed." };
}

/** What a bulk edit can change. Every field is optional; omitted = untouched. */
export type BulkPatch = {
  state?: DebugState;
  priority?: DebugPriority;
  /** "" clears the board (moves to General). */
  project_id?: string | null;
  /** "claim" takes the tasks for yourself; "unclaim" releases them. */
  claim?: "claim" | "unclaim";
};

export type BulkResult = ActionResult & {
  /** How many rows actually changed. */
  changed?: number;
  /** How many were skipped because they no longer qualified. */
  skipped?: number;
  /** Which rows changed, so the board can undo its optimistic edit on the rest. */
  changedIds?: string[];
};

/**
 * Apply one patch to MANY tasks in a single trip.
 *
 * ⚠️ PARTIAL SUCCESS IS THE CONTRACT, not an edge case. This is a shared,
 * realtime board: between the moment you select ten tasks and the moment you
 * hit Claim, a teammate can take three of them. The two ownership guards are
 * therefore preserved exactly as the single-task actions have them —
 *
 *   claim   → `.is("assignee_id", null)`        (first click wins; see claimTask)
 *   unclaim → `.eq("assignee_id", ctx.userId)`  unless admin (see unclaimTask,
 *             and `private.debug_guard_unclaim()` from migration 0035, which
 *             enforces the same rule in the database)
 *
 * — so the update simply doesn't match the rows that no longer qualify. We then
 * report the split (`changed` / `skipped`) instead of claiming a blanket
 * success. Reporting "Done" for a batch where three rows silently did nothing
 * is the same class of silent lie that Phase 0 removed from the read path.
 */
export async function updateTasks(
  ids: string[],
  patch: BulkPatch
): Promise<BulkResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return { ok: false, message: "Nothing selected." };

  // Build the update from whitelisted values only — same gate as updateTask.
  const update: Record<string, unknown> = {};
  if (patch.state !== undefined) {
    if (!STATES.includes(patch.state)) return { ok: false, message: "Invalid state." };
    update.state = patch.state;
  }
  if (patch.priority !== undefined) {
    if (!PRIORITIES.includes(patch.priority)) {
      return { ok: false, message: "Invalid priority." };
    }
    update.priority = patch.priority;
  }
  if (patch.project_id !== undefined) update.project_id = patch.project_id || null;
  if (patch.claim === "claim") update.assignee_id = ctx.userId;
  if (patch.claim === "unclaim") update.assignee_id = null;

  if (Object.keys(update).length === 0) {
    return { ok: false, message: "Nothing to change." };
  }

  // Releasing a task and setting its state are two moves that contradict each
  // other in one write (the row would end unclaimed with a fresh state, which
  // the state guard exists to prevent). No caller combines them today; refuse
  // rather than let the database trigger reject it with a raw exception.
  if (update.state !== undefined && patch.claim === "unclaim") {
    return {
      ok: false,
      message: "Unclaim and set state are separate moves — release them first.",
    };
  }

  const query = ctx.supabase.from("debug_tasks").update(update).in("id", unique);
  // The ownership guards — see the block comment above.
  if (patch.claim === "claim") query.is("assignee_id", null);
  if (patch.claim === "unclaim" && !ctx.isAdmin) {
    query.eq("assignee_id", ctx.userId);
  }
  // State needs a holder — the same rule as setTaskState, applied the same
  // way: rows without an assignee simply aren't matched, and the changed /
  // skipped split reports them. When the patch also CLAIMS, the claim guard
  // above already scopes the write and the rows gain their holder in the same
  // statement, so the state may ride along.
  if (update.state !== undefined && patch.claim !== "claim") {
    query.not("assignee_id", "is", null);
  }

  const { data, error } = await query.select("id");
  if (error) return { ok: false, message: error.message };

  const changed = data?.length ?? 0;
  const skipped = unique.length - changed;

  revalidatePath("/debug");

  if (changed === 0) {
    return {
      ok: false,
      message:
        patch.claim === "claim"
          ? "Those are all taken already."
          : patch.claim === "unclaim"
            ? "None of those are yours to unclaim."
            : update.state !== undefined
              ? "Those are all unclaimed — claim a task before setting its state."
              : "Nothing changed.",
      changed,
      skipped,
    };
  }

  // Name the split when some rows didn't qualify — "Claimed 7 — 3 were already
  // taken" tells you what happened; "Done" would not.
  const verb =
    patch.claim === "claim"
      ? "Claimed"
      : patch.claim === "unclaim"
        ? "Unclaimed"
        : "Updated";
  const tail =
    skipped > 0
      ? patch.claim === "claim"
        ? ` — ${skipped} ${skipped === 1 ? "was" : "were"} already taken.`
        : patch.claim === "unclaim"
          ? ` — ${skipped} ${skipped === 1 ? "wasn't" : "weren't"} yours.`
          : update.state !== undefined
            ? ` — ${skipped} unclaimed.`
            : ` — ${skipped} unchanged.`
      : ".";
  return {
    ok: true,
    message: `${verb} ${changed}${tail}`,
    changed,
    skipped,
    changedIds: data.map((row) => row.id as string),
  };
}

/**
 * Delete tasks, then the screenshots they owned. In that order: RLS drops a row
 * this person may not delete without an error, so only the returned ids prove a
 * task is gone and its files are safe to remove. The row cascade takes the image
 * ROWS with it, so their paths are read first.
 *
 * The files are best-effort: a leftover object must not fail a finished delete.
 */
async function deleteWithImages(
  supabase: SessionContext["supabase"],
  taskIds: string[]
): Promise<{ deleted: number; error: string | null }> {
  const { data: images } = await supabase
    .from("debug_task_images")
    .select("task_id, file_path")
    .in("task_id", taskIds);

  const { data, error } = await supabase
    .from("debug_tasks")
    .delete()
    .in("id", taskIds)
    .select("id");
  if (error) return { deleted: 0, error: error.message };

  const gone = new Set(data.map((t) => t.id as string));
  const paths = (images ?? []).filter((i) => gone.has(i.task_id)).map((i) => i.file_path);
  if (paths.length > 0) await supabase.storage.from("debug").remove(paths);
  return { deleted: gone.size, error: null };
}

export async function deleteTask(taskId: string): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const { deleted, error } = await deleteWithImages(ctx.supabase, [taskId]);
  if (error) return { ok: false, message: error };
  if (deleted === 0) {
    return { ok: false, message: "Only whoever posted it, or an admin, can delete it." };
  }

  revalidatePath("/debug");
  return { ok: true, message: "Task deleted." };
}

/**
 * Admin-only bulk hard-delete — the escape valve for archived tasks so they
 * don't pile up invisibly forever. requireAdmin (not just section) because it
 * removes tasks created by anyone. RLS already permits admin deletes; the guard
 * is the app-level gate.
 */
export async function deleteTasks(taskIds: string[]): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireAdmin();

  const ids = taskIds.filter(Boolean);
  if (ids.length === 0) return { ok: false, message: "Nothing selected." };

  const { deleted, error } = await deleteWithImages(ctx.supabase, ids);
  if (error) return { ok: false, message: error };

  revalidatePath("/debug");
  return {
    ok: true,
    message: `Deleted ${deleted} task${deleted === 1 ? "" : "s"}.`,
  };
}

// ---- Screenshots -----------------------------------------------------------

/**
 * Record an already-uploaded screenshot. The BYTES go browser → private bucket
 * (same path as learn's sprint files); this only writes the index row, so a
 * large upload never travels through a server action.
 *
 * The cap is enforced here rather than only in the UI: the client already
 * counts, but a second tab could push a seventh past it.
 */
export async function addTaskImage(input: {
  taskId: string;
  filePath: string;
  width: number | null;
  height: number | null;
  /**
   * Skip the path revalidation. The create form attaches images in a loop and
   * then navigates to /debug, so revalidating once per image would do the same
   * work up to six times for a page that's about to be refetched anyway.
   */
  skipRevalidate?: boolean;
}): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const { count } = await ctx.supabase
    .from("debug_task_images")
    .select("id", { count: "exact", head: true })
    .eq("task_id", input.taskId);
  if ((count ?? 0) >= MAX_IMAGES_PER_TASK) {
    // Undo the upload — otherwise the bytes sit in the bucket with no row
    // pointing at them, which nothing would ever clean up.
    await ctx.supabase.storage.from("debug").remove([input.filePath]);
    return {
      ok: false,
      message: `That task already has ${MAX_IMAGES_PER_TASK} images.`,
    };
  }

  const { data: created, error } = await ctx.supabase
    .from("debug_task_images")
    .insert({
      task_id: input.taskId,
      file_path: input.filePath,
      width: input.width,
      height: input.height,
      is_demo: ctx.showcase,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) {
    await ctx.supabase.storage.from("debug").remove([input.filePath]);
    return { ok: false, message: error.message };
  }

  if (!input.skipRevalidate) revalidatePath("/debug");
  return { ok: true, message: "Image attached.", id: created.id as string };
}

/** Delete one screenshot — the row AND the stored object, never just one. */
export async function deleteTaskImage(imageId: string): Promise<ActionResult> {
  const stop = await blockIfReadOnly("debug");
  if (stop) return stop;
  const ctx = await requireSection("debug");

  const { data: removed, error } = await ctx.supabase
    .from("debug_task_images")
    .delete()
    .eq("id", imageId)
    .select("file_path");
  if (error) return { ok: false, message: error.message };
  // RLS refuses by matching nothing, not with an error. The storage policy is
  // looser than the row's, so going on here would destroy a teammate's file and
  // leave its row behind.
  if (!removed || removed.length === 0) {
    return {
      ok: false,
      message: "Only whoever added that image (or an admin) can remove it.",
    };
  }

  await ctx.supabase.storage.from("debug").remove(removed.map((r) => r.file_path));

  revalidatePath("/debug");
  return { ok: true, message: "Image removed." };
}
