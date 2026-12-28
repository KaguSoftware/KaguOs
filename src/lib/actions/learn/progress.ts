"use server";

import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/action-result";
import { sectionWrite } from "@/lib/actions/guards";

/**
 * Self-enrollment on an `open` sprint. RLS is the real gate (open + not ended +
 * your own row); this only translates its refusal into a sentence.
 */
export async function joinSprint(sprintId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;
  if (!sprintId) return fail("Missing sprint id.");

  // DO NOTHING on conflict: joining a sprint you're already in is a no-op, and
  // the merge form is an UPDATE only admins have a policy for.
  const { error } = await ctx.supabase
    .from("sprint_participants")
    .upsert(
      { sprint_id: sprintId, user_id: ctx.userId },
      { onConflict: "sprint_id,user_id", ignoreDuplicates: true }
    );
  if (error) {
    return {
      ok: false,
      message:
        error.code === "42501"
          ? "This sprint isn't open to join."
          : error.message,
    };
  }

  revalidatePath("/learn");
  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "You're in." };
}

/** Leaving is only possible before the sprint starts — RLS enforces the window. */
export async function leaveSprint(sprintId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  const { error, count } = await ctx.supabase
    .from("sprint_participants")
    .delete({ count: "exact" })
    .eq("sprint_id", sprintId)
    .eq("user_id", ctx.userId);
  if (error) return fail(error);
  // RLS filters the row out rather than erroring, so a no-op delete is the
  // "sprint already started" case.
  if (count === 0) {
    return fail("The sprint has started — you can't leave now.");
  }

  revalidatePath("/learn");
  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "You left the sprint." };
}

/** Participants tick their OWN goals; RLS restricts rows to user_id = auth.uid(). */
export async function toggleGoalProgress(
  goalId: string,
  sprintId: string,
  done: boolean
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  // ON CONFLICT DO NOTHING, not merge: ticking an already-ticked goal (a stale
  // tab, a double click) has nothing to write, and the merge form is an UPDATE
  // this table has no policy for — see the note in submitProof.
  const { error } = done
    ? await ctx.supabase
        .from("sprint_goal_progress")
        .upsert(
          { goal_id: goalId, user_id: ctx.userId },
          { onConflict: "goal_id,user_id", ignoreDuplicates: true }
        )
    : await ctx.supabase
        .from("sprint_goal_progress")
        .delete()
        .eq("goal_id", goalId)
        .eq("user_id", ctx.userId);
  if (error) {
    return {
      ok: false,
      message: error.code === "42501" ? "You're not a participant of this sprint." : error.message,
    };
  }

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: done ? "Nice — ticked." : "Unticked." };
}

/**
 * The playbook's twin of toggleGoalProgress: same participant gate, same
 * per-person store, different noun. Kept separate from the goal toggle because
 * watching a video is not clearing a goal — a stage stays uncleared however
 * much of its reading you've done, and the two counts must not merge.
 */
export async function toggleResourceWatched(
  resourceId: string,
  sprintId: string,
  watched: boolean
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  const { error } = watched
    ? await ctx.supabase
        .from("sprint_resource_progress")
        .upsert(
          { resource_id: resourceId, user_id: ctx.userId },
          { onConflict: "resource_id,user_id", ignoreDuplicates: true }
        )
    : await ctx.supabase
        .from("sprint_resource_progress")
        .delete()
        .eq("resource_id", resourceId)
        .eq("user_id", ctx.userId);
  if (error) {
    return {
      ok: false,
      message:
        error.code === "42501"
          ? "You're not a participant of this sprint."
          : error.message,
    };
  }

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: watched ? "Marked watched." : "Unmarked." };
}
