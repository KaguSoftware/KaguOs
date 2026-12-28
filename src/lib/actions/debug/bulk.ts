"use server";

import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/action-result";
import type { DebugPriority, DebugState } from "@/lib/types";
import { sectionWrite, sectionAdmin } from "@/lib/actions/guards";
import { STATES, PRIORITIES, purgeTaskImages } from "@/lib/actions/debug/shared";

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
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return fail("Nothing selected.");

  // Build the update from whitelisted values only — same gate as updateTask.
  const update: Record<string, unknown> = {};
  if (patch.state !== undefined) {
    if (!STATES.includes(patch.state)) return fail("Invalid state.");
    update.state = patch.state;
  }
  if (patch.priority !== undefined) {
    if (!PRIORITIES.includes(patch.priority)) {
      return fail("Invalid priority.");
    }
    update.priority = patch.priority;
  }
  if (patch.project_id !== undefined) update.project_id = patch.project_id || null;
  if (patch.claim === "claim") update.assignee_id = ctx.userId;
  if (patch.claim === "unclaim") update.assignee_id = null;

  if (Object.keys(update).length === 0) {
    return fail("Nothing to change.");
  }

  // Releasing a task and setting its state are two moves that contradict each
  // other in one write (the row would end unclaimed with a fresh state, which
  // the state guard exists to prevent). No caller combines them today; refuse
  // rather than let the database trigger reject it with a raw exception.
  if (update.state !== undefined && patch.claim === "unclaim") {
    return fail("Unclaim and set state are separate moves — release them first.");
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
  if (error) return fail(error);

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
 * Admin-only bulk hard-delete — the escape valve for archived tasks so they
 * don't pile up invisibly forever. requireAdmin (not just section) because it
 * removes tasks created by anyone. RLS already permits admin deletes; the guard
 * is the app-level gate.
 */
export async function deleteTasks(taskIds: string[]): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("debug");
  if (stop) return stop;

  const ids = taskIds.filter(Boolean);
  if (ids.length === 0) return fail("Nothing selected.");

  await purgeTaskImages(ctx.supabase, ids);
  const { error } = await ctx.supabase
    .from("debug_tasks")
    .delete()
    .in("id", ids);
  if (error) return fail(error);

  revalidatePath("/debug");
  return {
    ok: true,
    message: `Deleted ${ids.length} task${ids.length === 1 ? "" : "s"}.`,
  };
}
