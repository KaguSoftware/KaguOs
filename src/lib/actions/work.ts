"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { blockIfReadOnly, requireSection, type SessionContext } from "@/lib/data/session";
import { notifySection, notifyUser } from "@/lib/actions/notify";
import { DEFAULT_PACK, INTAKE_PACKS, NO_PACK } from "@/lib/intake";
import type { ActionResult } from "@/lib/actions/account";
import type { ProjectStatus } from "@/lib/types";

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

const PROJECT_STATUSES: ProjectStatus[] = ["planning", "active", "paused", "done"];

function cleanUrl(value: FormDataEntryValue | null): string | null {
  const url = String(value ?? "").trim();
  if (!url) return null;
  return /^https?:\/\//.test(url) ? url : `https://${url}`;
}

function projectFields(formData: FormData) {
  // No required fields (create-flow rule) — fallbacks keep NOT NULL columns valid.
  const name =
    String(formData.get("name") ?? "").trim().slice(0, 120) || "Untitled project";
  const status = String(formData.get("status") ?? "planning") as ProjectStatus;
  return {
    name,
    client: String(formData.get("client") ?? "").trim() || null,
    status: PROJECT_STATUSES.includes(status) ? status : "planning",
    sector: String(formData.get("sector") ?? "").trim() || null,
    type: String(formData.get("type") ?? "").trim() || null,
    repo_url: cleanUrl(formData.get("repo_url")),
    prod_url: cleanUrl(formData.get("prod_url")),
    notes: String(formData.get("notes") ?? "").trim() || null,
    due_on: String(formData.get("due_on") ?? "").trim() || null,
    // Which questions this project's client is asked (0073). Validated against
    // the registry rather than stored raw: the column is free text by design,
    // but there is no reason to let a hand-crafted POST write a key that
    // `packFor()` will only ever fall back from.
    intake_pack: intakePackKey(formData.get("intake_pack")),
  };
}

/**
 * "" / unknown → null, which reads as the general pack. 'none' is kept as it
 * is: it means no pack at all, and collapsing it to null here would silently
 * hand the client the general questionnaire the next time anyone saved the form.
 */
function intakePackKey(raw: FormDataEntryValue | null): string | null {
  const key = String(raw ?? "").trim();
  if (key === NO_PACK) return NO_PACK;
  if (!key || key === DEFAULT_PACK) return null;
  return key in INTAKE_PACKS ? key : null;
}

export async function createProject(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const fields = projectFields(formData);

  const { error } = await ctx.supabase
    .from("projects")
    .insert({ ...fields, created_by: ctx.userId });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/work");
  return { ok: true, message: "Project created." };
}

export async function updateProject(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const id = String(formData.get("id") ?? "");
  const fields = projectFields(formData);
  if (!id) return { ok: false, message: "Missing project id." };

  const { error } = await ctx.supabase.from("projects").update(fields).eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/work");
  revalidatePath(`/work/projects/${id}`);
  return { ok: true, message: "Saved." };
}

/**
 * Flip one project's status, without touching any other field.
 *
 * Separate from `updateProject` because the work table edits status in place:
 * the row has no form behind it, so routing this through `projectFields()`
 * would mean synthesising a FormData of every column just to change one — and
 * any column the table doesn't know about would be written back as its
 * fallback ("Untitled project", null client) on every click.
 */
export async function setProjectStatus(
  projectId: string,
  status: ProjectStatus
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  if (!PROJECT_STATUSES.includes(status)) {
    return { ok: false, message: "Unknown status." };
  }

  const { error } = await ctx.supabase
    .from("projects")
    .update({ status })
    .eq("id", projectId);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/work");
  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: `Status set to ${status}.` };
}

export async function deleteProject(projectId: string): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");

  // The row cascade drops test-account screenshot ROWS but knows nothing about
  // storage, so read their paths first and remove the objects after.
  const { data: shots } = await ctx.supabase
    .from("project_test_account_images")
    .select("file_path")
    .eq("project_id", projectId);

  // RLS drops a row this person may not delete without an error, so only a
  // returned row proves the project is gone and its files are safe to remove.
  const { data: deleted, error } = await ctx.supabase
    .from("projects")
    .delete()
    .eq("id", projectId)
    .select("id");
  if (error) return { ok: false, message: error.message };
  if (deleted.length === 0) {
    return {
      ok: false,
      message: "Only whoever created it, or an admin, can delete it.",
    };
  }

  // Best-effort: a storage hiccup must not undo or block a finished delete.
  const paths = (shots ?? []).map((s) => s.file_path as string);
  if (paths.length > 0) {
    await ctx.supabase.storage.from("test-accounts").remove(paths);
  }

  revalidatePath("/work");
  redirect("/work");
}

export async function createIdea(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const title =
    String(formData.get("title") ?? "").trim().slice(0, 200) || "Untitled idea";
  const body = String(formData.get("body") ?? "").trim();
  const sector = String(formData.get("sector") ?? "").trim() || null;
  const type = String(formData.get("type") ?? "").trim() || null;
  // A suggestion for an existing project rather than a proposal for a new one.
  const projectId = String(formData.get("project_id") ?? "").trim() || null;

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
  if (error) return { ok: false, message: error.message };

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
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const title = fields.title.trim().slice(0, 200);
  if (!title) return { ok: false, message: "An idea needs a title." };

  const { error } = await ctx.supabase
    .from("ideas")
    .update({ title, body: fields.body.trim() || null })
    .eq("id", ideaId);
  if (error) return { ok: false, message: error.message };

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
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");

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
  if (error) return { ok: false, message: error.message };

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
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const ideaId = String(formData.get("idea_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!ideaId) return { ok: false, message: "Missing idea id." };
  if (body.length < 1) return { ok: false, message: "Write something first." };

  const { error } = await ctx.supabase
    .from("idea_comments")
    .insert({ idea_id: ideaId, body, created_by: ctx.userId });
  if (error) return { ok: false, message: error.message };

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
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");

  const { error } = await ctx.supabase
    .from("idea_comments")
    .delete()
    .eq("id", commentId);
  if (error) return { ok: false, message: error.message };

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
    return { ok: false, message: createError?.message ?? "Could not create project." };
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
      ? { ok: false, message: updateError.message }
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
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");

  const { data: idea, error: readError } = await ctx.supabase
    .from("ideas")
    .select("id, title, body, sector, type, status, created_by, project_id")
    .eq("id", ideaId)
    .single();
  if (readError || !idea) return { ok: false, message: "Idea not found." };
  if (idea.status === "promoted") {
    return { ok: false, message: "Already promoted." };
  }
  // Same rule as auto-promote, enforced on the manual button too — a suggestion
  // filed inside a project is not a candidate to become its own project.
  if (idea.project_id) {
    return {
      ok: false,
      message: "This idea belongs to a project, so it can't become one.",
    };
  }

  const result = await promoteIdeaCore(ctx, idea, false);
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/work");
  redirect(`/work/projects/${result.projectId}`);
}

export async function setIdeaStatus(
  ideaId: string,
  status: "open" | "archived"
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");

  const { data: idea, error } = await ctx.supabase
    .from("ideas")
    .update({ status })
    .eq("id", ideaId)
    .select("project_id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };

  revalidatePath("/work");
  revalidatePath(`/work/ideas/${ideaId}`);
  if (idea?.project_id) revalidatePath(`/work/projects/${idea.project_id}/ideas`);
  return { ok: true, message: status === "archived" ? "Idea archived." : "Idea reopened." };
}

export async function deleteIdea(ideaId: string): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");

  const { data: idea, error } = await ctx.supabase
    .from("ideas")
    .delete()
    .eq("id", ideaId)
    .select("project_id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!idea) {
    return { ok: false, message: "Only whoever posted it, or an admin, can delete it." };
  }

  // Back to the list it was in: a project's ideas never show on the Work page.
  const list = idea.project_id
    ? `/work/projects/${idea.project_id}/ideas`
    : "/work?tab=ideas";
  revalidatePath(idea.project_id ? list : "/work");
  redirect(list);
}
