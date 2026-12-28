"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { type SessionContext } from "@/lib/data/session";
import { notifySection, notifyUser } from "@/lib/actions/notify";
import { fail, type ActionResult } from "@/lib/action-result";
import { sectionWrite } from "@/lib/actions/guards";
import { text, textOrNull } from "@/lib/form-data";

/**
 * After the response, look up an idea's author and notify them a comment
 * landed. The SELECT is deferred so the comment save never waits on it.
 */
function notifyIdeaAuthor(ctx: SessionContext, ideaId: string) {
  after(async () => {
    const { data: idea } = await ctx.supabase
      .from("ideas")
      .select("title, created_by")
      .eq("id", ideaId)
      .single();
    if (idea?.created_by) {
      notifyUser(ctx, idea.created_by, {
        kind: "idea_comment",
        title: `New comment on "${idea.title}"`,
        href: `/work/ideas/${ideaId}`,
      });
    }
  });
}

export async function createIdea(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;
  const title =
    text(formData, "title").slice(0, 200) || "Untitled idea";
  const body = text(formData, "body");
  const sector = textOrNull(formData, "sector");
  const type = textOrNull(formData, "type");
  // A suggestion for an existing project rather than a proposal for a new one.
  const projectId = textOrNull(formData, "project_id");

  // Snapshot how many people must unanimously upvote this to auto-promote, at
  // the moment it's posted. Freezing it here means a teammate who joins Work
  // later can't retroactively "un-pass" an idea that already cleared the bar.
  // Project-scoped ideas never auto-promote, so the snapshot is pointless for
  // them — left null so nothing downstream renders a bar they can't reach.
  const { data: requiredCount } = projectId
    ? { data: null }
    : await ctx.supabase.rpc("work_access_count");

  const { error } = await ctx.supabase.from("ideas").insert({
    title,
    body: body || null,
    sector,
    type,
    project_id: projectId,
    created_by: ctx.userId,
    required_count: requiredCount ?? null,
  });
  if (error) return fail(error);

  const href = projectId ? `/work/projects/${projectId}/ideas` : "/work?tab=ideas";
  notifySection(ctx, "work", {
    kind: "idea_new",
    title: `New idea: ${title}`,
    href,
  });

  revalidatePath("/work");
  if (projectId) revalidatePath(`/work/projects/${projectId}/ideas`);
  return { ok: true, message: "Idea posted." };
}

export async function updateIdea(
  ideaId: string,
  fields: { title: string; body: string }
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;
  const title = fields.title.trim().slice(0, 200);
  if (!title) return fail("An idea needs a title.");

  const { error } = await ctx.supabase
    .from("ideas")
    .update({ title, body: fields.body.trim() || null })
    .eq("id", ideaId);
  if (error) return fail(error);

  revalidatePath("/work");
  revalidatePath(`/work/ideas/${ideaId}`);
  return { ok: true, message: "Idea updated." };
}

/**
 * Cast, change, or clear this user's vote on an idea.
 *   value  1 → upvote, -1 → downvote, 0 → remove my vote entirely
 * After the write, if the idea just reached a unanimous upvote it auto-promotes
 * to a project (see maybeAutoPromote). Returns { promotedProjectId } on that path
 * so the client can route to the new project, or { promoteError } when the vote
 * was saved but the promotion it triggered failed.
 */
export async function setVote(
  ideaId: string,
  value: -1 | 0 | 1
): Promise<ActionResult & { promotedProjectId?: string; promoteError?: string }> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;

  const { error } =
    value === 0
      ? await ctx.supabase
          .from("idea_votes")
          .delete()
          .eq("idea_id", ideaId)
          .eq("user_id", ctx.userId)
      : await ctx.supabase
          .from("idea_votes")
          .upsert({ idea_id: ideaId, user_id: ctx.userId, value });
  if (error) return fail(error);

  // A fresh upvote is the only thing that can push an idea over the unanimous
  // line — a downvote or a removal never promotes, so only check on value === 1.
  const promoted = value === 1 ? await maybeAutoPromote(ctx, ideaId) : null;

  revalidatePath("/work");
  revalidatePath(`/work/ideas/${ideaId}`);
  const message =
    value === 0 ? "Vote removed." : value === 1 ? "Upvoted." : "Downvoted.";
  return {
    ok: true,
    message,
    promotedProjectId: promoted?.ok ? promoted.projectId : undefined,
    promoteError: promoted && !promoted.ok ? promoted.message : undefined,
  };
}

export async function addComment(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;
  const ideaId = text(formData, "idea_id");
  const body = text(formData, "body");
  if (!ideaId) return fail("Missing idea id.");
  if (body.length < 1) return fail("Write something first.");

  const { error } = await ctx.supabase
    .from("idea_comments")
    .insert({ idea_id: ideaId, body, created_by: ctx.userId });
  if (error) return fail(error);

  // Let the idea's author know someone weighed in — off the critical path.
  // The author lookup + notify run after the response (inside notifyIdeaAuthor).
  notifyIdeaAuthor(ctx, ideaId);

  revalidatePath(`/work/ideas/${ideaId}`);
  return { ok: true, message: "Comment added." };
}

export async function deleteComment(
  commentId: string,
  ideaId: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("idea_comments")
    .delete()
    .eq("id", commentId);
  if (error) return fail(error);

  revalidatePath(`/work/ideas/${ideaId}`);
  return { ok: true, message: "Comment deleted." };
}

type IdeaForPromotion = {
  id: string;
  title: string;
  body: string | null;
  sector: string | null;
  type: string | null;
  status: string;
  created_by: string | null;
};

type Promotion =
  | { ok: true; projectId: string }
  /** `raced`: someone else promoted it first, so nothing actually went wrong. */
  | { ok: false; message: string; raced?: true };

/**
 * Shared idea → project core, used by BOTH the manual "Promote" button and the
 * unanimous auto-promote. Creates the project, flips the idea to promoted, and
 * notifies the author. Returns the new project id (or an error) — the caller
 * decides whether to redirect (manual) or hand the id back to the client (auto).
 * Does NOT redirect or revalidate; that's the caller's job.
 */
async function promoteIdeaCore(
  ctx: SessionContext,
  idea: IdeaForPromotion,
  auto: boolean
): Promise<Promotion> {
  const { data: project, error: createError } = await ctx.supabase
    .from("projects")
    .insert({
      name: idea.title,
      notes: idea.body,
      status: "planning",
      sector: idea.sector,
      type: idea.type,
      // The promoter, not the idea's author: RLS only accepts your own id here.
      // The idea still names its author and links to this project.
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (createError || !project) {
    return fail(createError?.message ?? "Could not create project.");
  }

  // The status filter decides a race between two promoters: only one of them
  // gets a row back.
  const { data: claimed, error: updateError } = await ctx.supabase
    .from("ideas")
    .update({
      status: "promoted",
      stage: "promoted",
      promoted_project_id: project.id,
    })
    .eq("id", idea.id)
    .neq("status", "promoted")
    .select("id");
  if (updateError || claimed.length === 0) {
    // Roll the orphan project back, best effort.
    await ctx.supabase.from("projects").delete().eq("id", project.id);
    return updateError
      ? fail(updateError)
      : { ok: false, message: "Already promoted.", raced: true };
  }

  if (idea.created_by) {
    notifyUser(ctx, idea.created_by, {
      kind: "idea_promoted",
      title: auto
        ? `Your idea "${idea.title}" was voted in — it's now a project`
        : `Your idea "${idea.title}" became a project`,
      href: `/work/projects/${project.id}`,
    });
  }

  return { ok: true, projectId: project.id };
}

/**
 * After a fresh upvote, promote the idea IFF everyone with Work access has
 * upvoted it and nobody has downvoted (a downvote is a veto). The bar is the
 * required_count snapshot taken when the idea was posted; a lone person voting
 * on their own idea (required_count < 2) never auto-promotes. Showcase ideas
 * never auto-promote — demo data must stay inert. Returns null when there was
 * nothing to promote. A failure here never fails the vote itself (the vote
 * already landed), but it is handed back so the voter hears about it.
 */
async function maybeAutoPromote(
  ctx: SessionContext,
  ideaId: string
): Promise<Promotion | null> {
  if (ctx.showcase) return null;

  const { data: idea } = await ctx.supabase
    .from("ideas")
    .select(
      "id, title, body, sector, type, status, created_by, required_count, project_id"
    )
    .eq("id", ideaId)
    .single();
  if (!idea || idea.status !== "open") return null;

  // ⚠️ A project-scoped idea NEVER auto-promotes. Promotion means "become a new
  // project", which is nonsense for "rename this screen" filed inside an
  // existing one — it would quietly spawn junk projects out of ordinary
  // feature suggestions. Voting still counts; it's how the team picks a
  // favourite, not a trigger.
  if (idea.project_id) return null;

  const required = idea.required_count ?? 0;
  if (required < 2) return null;

  const { data: votes } = await ctx.supabase
    .from("idea_votes")
    .select("value")
    .eq("idea_id", ideaId);
  const upvotes = (votes ?? []).filter((v) => v.value === 1).length;
  const downvotes = (votes ?? []).filter((v) => v.value === -1).length;

  // Unanimous means EVERYONE with access actively upvoted and no one vetoed.
  if (downvotes > 0 || upvotes < required) return null;

  const result = await promoteIdeaCore(ctx, idea, true);
  if (!result.ok) return result.raced ? null : result;

  notifySection(ctx, "work", {
    kind: "idea_promoted",
    title: `"${idea.title}" was voted in and became a project`,
    href: `/work/projects/${result.projectId}`,
  });
  return result;
}

/** Idea → project (manual button). Creates the project, then redirects to it. */
export async function promoteIdea(ideaId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;

  const { data: idea, error: readError } = await ctx.supabase
    .from("ideas")
    .select("id, title, body, sector, type, status, created_by, project_id")
    .eq("id", ideaId)
    .single();
  if (readError || !idea) return fail("Idea not found.");
  if (idea.status === "promoted") {
    return fail("Already promoted.");
  }
  // Same rule as auto-promote, enforced on the manual button too — a suggestion
  // filed inside a project is not a candidate to become its own project.
  if (idea.project_id) {
    return fail("This idea belongs to a project, so it can't become one.");
  }

  const result = await promoteIdeaCore(ctx, idea, false);
  if (!result.ok) return fail(result.message);

  revalidatePath("/work");
  redirect(`/work/projects/${result.projectId}`);
}

export async function setIdeaStatus(
  ideaId: string,
  status: "open" | "archived"
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;

  const { data: idea, error } = await ctx.supabase
    .from("ideas")
    .update({ status })
    .eq("id", ideaId)
    .select("project_id")
    .maybeSingle();
  if (error) return fail(error);

  revalidatePath("/work");
  revalidatePath(`/work/ideas/${ideaId}`);
  if (idea?.project_id) revalidatePath(`/work/projects/${idea.project_id}/ideas`);
  return { ok: true, message: status === "archived" ? "Idea archived." : "Idea reopened." };
}

export async function deleteIdea(ideaId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;

  const { data: idea, error } = await ctx.supabase
    .from("ideas")
    .delete()
    .eq("id", ideaId)
    .select("project_id")
    .maybeSingle();
  if (error) return fail(error);
  if (!idea) {
    return fail("Only whoever posted it, or an admin, can delete it.");
  }

  // Back to the list it was in: a project's ideas never show on the Work page.
  const list = idea.project_id
    ? `/work/projects/${idea.project_id}/ideas`
    : "/work?tab=ideas";
  revalidatePath(idea.project_id ? list : "/work");
  redirect(list);
}
