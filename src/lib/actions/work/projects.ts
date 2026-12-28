"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DEFAULT_PACK, INTAKE_PACKS, NO_PACK } from "@/lib/intake";
import { fail, type ActionResult } from "@/lib/action-result";
import type { ProjectStatus } from "@/lib/types";
import { sectionWrite } from "@/lib/actions/guards";
import { oneOf, text, textOrNull } from "@/lib/form-data";
import { cleanUrl } from "@/lib/clean-url";

const PROJECT_STATUSES: ProjectStatus[] = ["planning", "active", "paused", "done"];

function projectFields(formData: FormData) {
  // No required fields (create-flow rule) — fallbacks keep NOT NULL columns valid.
  const name =
    text(formData, "name").slice(0, 120) || "Untitled project";
  return {
    name,
    client: textOrNull(formData, "client"),
    status: oneOf(formData.get("status"), PROJECT_STATUSES, "planning"),
    sector: textOrNull(formData, "sector"),
    type: textOrNull(formData, "type"),
    repo_url: cleanUrl(formData.get("repo_url")),
    prod_url: cleanUrl(formData.get("prod_url")),
    notes: textOrNull(formData, "notes"),
    due_on: textOrNull(formData, "due_on"),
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
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;
  const fields = projectFields(formData);

  const { error } = await ctx.supabase
    .from("projects")
    .insert({ ...fields, created_by: ctx.userId });
  if (error) return fail(error);

  revalidatePath("/work");
  return { ok: true, message: "Project created." };
}

export async function updateProject(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;
  const id = text(formData, "id");
  const fields = projectFields(formData);
  if (!id) return fail("Missing project id.");

  const { error } = await ctx.supabase.from("projects").update(fields).eq("id", id);
  if (error) return fail(error);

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
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;
  if (!PROJECT_STATUSES.includes(status)) {
    return fail("Unknown status.");
  }

  const { error } = await ctx.supabase
    .from("projects")
    .update({ status })
    .eq("id", projectId);
  if (error) return fail(error);

  revalidatePath("/work");
  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: `Status set to ${status}.` };
}

export async function deleteProject(projectId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("work");
  if (stop) return stop;

  // The row cascade drops test-account screenshot ROWS but knows nothing about
  // storage, so read their paths first and remove the objects after.
  const { data: shots, error: shotsError } = await ctx.supabase
    .from("project_test_account_images")
    .select("file_path")
    .eq("project_id", projectId);
  if (shotsError) return fail(shotsError);

  // RLS drops a row this person may not delete without an error, so only a
  // returned row proves the project is gone and its files are safe to remove.
  const { data: deleted, error } = await ctx.supabase
    .from("projects")
    .delete()
    .eq("id", projectId)
    .select("id");
  if (error) return fail(error);
  if (deleted.length === 0) {
    return fail("Only whoever created it, or an admin, can delete it.");
  }

  // Best-effort: a storage hiccup must not undo or block a finished delete.
  const paths = (shots ?? []).map((s) => s.file_path as string);
  if (paths.length > 0) {
    await ctx.supabase.storage.from("test-accounts").remove(paths);
  }

  revalidatePath("/work");
  redirect("/work");
}
