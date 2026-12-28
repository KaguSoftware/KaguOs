"use server";

import { revalidatePath } from "next/cache";
import { notifyAdmins, notifyUser } from "@/lib/actions/notify";
import { fail, type ActionResult } from "@/lib/action-result";
import { sectionWrite, sectionAdmin } from "@/lib/actions/guards";

export type ProofDraft = {
  body: string;
  /** Uploaded client-side to `learn/proof/<uid>/…` before this runs. */
  filePath: string | null;
  fileName: string | null;
};

/**
 * Hand in the proof for a stage — and clear the stage in the same action. A
 * stage with proof text but no proof goal has nothing to tick: it clears on its
 * other goals, and the box says so (see ProofBlock).
 *
 * The two writes are deliberately one call. If handing in and ticking were
 * separate the two could disagree, and the disagreement everyone would hit is
 * the useless one: a proof goal ticked with nothing behind it. Handing in
 * again (a better answer, a fixed file) edits the same row and puts it back in
 * review — which is what the RLS with_check enforces, so a caller can't quietly
 * keep an old "accepted".
 */
export async function submitProof(
  sprintId: string,
  stageId: string,
  draft: ProofDraft
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  const body = draft.body.trim().slice(0, 8000);
  const filePath = draft.filePath?.trim() || null;
  if (!body && !filePath) {
    return fail("Write your proof or attach a file first.");
  }
  if (!sprintId || !stageId) return fail("Missing stage id.");

  // Both reads in one wave: the file being replaced (to delete after), and the
  // stage's proof goal (to tick). The goal is looked up here rather than passed
  // in — the client shouldn't get to name which goal a hand-in clears.
  const [{ data: existing }, { data: proofGoal }] = await Promise.all([
    ctx.supabase
      .from("sprint_proof_submissions")
      .select("file_path")
      .eq("stage_id", stageId)
      .eq("user_id", ctx.userId)
      .maybeSingle(),
    ctx.supabase
      .from("sprint_goals")
      .select("id")
      .eq("stage_id", stageId)
      .eq("is_proof", true)
      .maybeSingle(),
  ]);

  const { error } = await ctx.supabase.from("sprint_proof_submissions").upsert(
    {
      stage_id: stageId,
      sprint_id: sprintId,
      user_id: ctx.userId,
      body: body || null,
      file_path: filePath,
      file_name: draft.fileName?.trim().slice(0, 200) || null,
      status: "submitted",
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "stage_id,user_id" }
  );
  if (error) {
    return {
      ok: false,
      message:
        error.code === "42501"
          ? "You're not a participant of this sprint."
          : error.message,
    };
  }

  // The tick. A failure here is reported, but the hand-in stays: the evidence
  // landing matters more than the checkbox, and re-submitting retries it.
  //
  // ignoreDuplicates, i.e. ON CONFLICT DO NOTHING, because the second hand-in
  // for a stage lands on a goal this action already ticked. The merge form
  // would be an UPDATE, and this table grants INSERT/DELETE only (0001, 0053) —
  // a re-submit died on "violates row-level security policy (USING expression)".
  // Nothing to merge anyway: the row is the fact that you cleared the goal, and
  // completed_at should stay the moment you first did.
  if (proofGoal) {
    const { error: tickError } = await ctx.supabase
      .from("sprint_goal_progress")
      .upsert(
        { goal_id: proofGoal.id, user_id: ctx.userId },
        { onConflict: "goal_id,user_id", ignoreDuplicates: true }
      );
    if (tickError) return fail(tickError);
  }

  // The replaced file, now that the row no longer points at it.
  if (existing?.file_path && existing.file_path !== filePath) {
    await ctx.supabase.storage.from("learn").remove([existing.file_path]);
  }

  const { data: stage } = await ctx.supabase
    .from("sprint_stages")
    .select("title")
    .eq("id", stageId)
    .maybeSingle();

  notifyAdmins(ctx, {
    kind: "learn_proof",
    title: `Proof handed in for “${stage?.title ?? "a stage"}”`,
    href: `/learn/${sprintId}`,
  });

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Handed in." };
}

/**
 * Take a hand-in back. It unticks the proof goal too: the tick was the claim
 * the hand-in made, so it can't outlive it.
 */
export async function withdrawProof(
  sprintId: string,
  stageId: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("learn");
  if (stop) return stop;

  const [{ data: existing }, { data: proofGoal }] = await Promise.all([
    ctx.supabase
      .from("sprint_proof_submissions")
      .select("file_path")
      .eq("stage_id", stageId)
      .eq("user_id", ctx.userId)
      .maybeSingle(),
    ctx.supabase
      .from("sprint_goals")
      .select("id")
      .eq("stage_id", stageId)
      .eq("is_proof", true)
      .maybeSingle(),
  ]);

  const { error } = await ctx.supabase
    .from("sprint_proof_submissions")
    .delete()
    .eq("stage_id", stageId)
    .eq("user_id", ctx.userId);
  if (error) return fail(error);

  if (proofGoal) {
    await ctx.supabase
      .from("sprint_goal_progress")
      .delete()
      .eq("goal_id", proofGoal.id)
      .eq("user_id", ctx.userId);
  }
  if (existing?.file_path) {
    await ctx.supabase.storage.from("learn").remove([existing.file_path]);
  }

  revalidatePath(`/learn/${sprintId}`);
  return { ok: true, message: "Hand-in withdrawn." };
}

/**
 * An admin's verdict on a hand-in. It changes what the row says, never what
 * the rail shows: the stage was cleared by the hand-in and stays cleared even
 * when changes are asked for, because "you did this on Tuesday" is still true.
 * What changes is that the person is told what's missing.
 */
export async function reviewProof(
  submissionId: string,
  sprintId: string,
  decision: "accepted" | "changes_requested",
  note: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionAdmin("learn");
  if (stop) return stop;

  const text = note.trim().slice(0, 2000);
  if (decision === "changes_requested" && !text) {
    return fail("Say what's missing — a bare rejection helps nobody.");
  }

  const { data: updated, error } = await ctx.supabase
    .from("sprint_proof_submissions")
    .update({
      status: decision,
      reviewed_by: ctx.userId,
      reviewed_at: new Date().toISOString(),
      review_note: text || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", submissionId)
    .eq("sprint_id", sprintId)
    .select("user_id, stage_id")
    .maybeSingle();
  if (error) return fail(error);
  if (!updated) return fail("That hand-in is gone.");

  const { data: stage } = await ctx.supabase
    .from("sprint_stages")
    .select("title")
    .eq("id", updated.stage_id)
    .maybeSingle();

  notifyUser(ctx, updated.user_id, {
    kind: "learn_review",
    title:
      decision === "accepted"
        ? `Proof accepted — ${stage?.title ?? "your stage"}`
        : `Changes asked for — ${stage?.title ?? "your stage"}`,
    href: `/learn/${sprintId}`,
  });

  revalidatePath(`/learn/${sprintId}`);
  return {
    ok: true,
    message: decision === "accepted" ? "Accepted." : "Changes requested.",
  };
}
