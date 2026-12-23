"use server";

import { revalidatePath } from "next/cache";
import { blockIfReadOnly, requireSection } from "@/lib/data/session";
import {
  MAX_TEST_ACCOUNT_IMAGES,
  TEST_ACCOUNTS_BUCKET,
} from "@/lib/test-accounts";
import type { ActionResult } from "@/lib/actions/account";

function clean(value: FormDataEntryValue | null, max = 300): string | null {
  const v = String(value ?? "").trim().slice(0, max);
  return v || null;
}

function fields(formData: FormData) {
  return {
    label: clean(formData.get("label"), 120),
    username: clean(formData.get("username")),
    password: clean(formData.get("password")),
    note: clean(formData.get("note"), 1000),
  };
}

type Ctx = Awaited<ReturnType<typeof requireSection>>;

/**
 * Snap a typed category onto one the project already knows, ignoring case and
 * spacing, so "admin accounts" lands in "Admin Accounts" instead of starting a
 * second group that looks the same. Names known only from the categories table
 * count too, so re-creating an emptied category picks its password back up. A
 * genuinely new name is kept as typed.
 */
async function resolveCategory(
  ctx: Ctx,
  projectId: string,
  raw: FormDataEntryValue | string | null
): Promise<string | null> {
  const typed = clean(raw, 60)?.replace(/\s+/g, " ") ?? null;
  if (!typed) return null;
  const [{ data: used }, { data: rows }] = await Promise.all([
    ctx.supabase
      .from("project_test_accounts")
      .select("category")
      .eq("project_id", projectId)
      .eq("is_demo", ctx.showcase)
      .not("category", "is", null),
    ctx.supabase
      .from("project_test_account_categories")
      .select("name")
      .eq("project_id", projectId)
      .eq("is_demo", ctx.showcase),
  ]);
  const known = [
    ...(used ?? []).map((r) => r.category as string),
    ...(rows ?? []).map((r) => r.name as string),
  ];
  return known.find((n) => n.toLowerCase() === typed.toLowerCase()) ?? typed;
}

/** The settings row for a category, if it has one. */
async function categoryRow(ctx: Ctx, projectId: string, name: string | null) {
  if (!name) return null;
  const { data } = await ctx.supabase
    .from("project_test_account_categories")
    .select("id, password")
    .eq("project_id", projectId)
    .eq("is_demo", ctx.showcase)
    .eq("name", name)
    .maybeSingle();
  return data as { id: string; password: string | null } | null;
}

/** Create or update a category's shared password (null clears it). */
async function writeCategoryPassword(
  ctx: Ctx,
  projectId: string,
  name: string,
  password: string | null
) {
  const existing = await categoryRow(ctx, projectId, name);
  if (existing) {
    return ctx.supabase
      .from("project_test_account_categories")
      .update({ password })
      .eq("id", existing.id);
  }
  return ctx.supabase.from("project_test_account_categories").insert({
    project_id: projectId,
    name,
    password,
    is_demo: ctx.showcase,
    created_by: ctx.userId,
  });
}

const EMPTY = "Fill in at least a name, a login or a password.";

export async function addTestAccount(
  projectId: string,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const row = fields(formData);
  const category = await resolveCategory(ctx, projectId, formData.get("category"));
  const shared = category ? (await categoryRow(ctx, projectId, category))?.password : null;
  // A blank password is fine when the category supplies one.
  if (!row.label && !row.username && !row.password && !shared) {
    return { ok: false, message: EMPTY };
  }

  // "Use as the category's shared password": the typed password moves onto the
  // category and the account inherits it, rather than keeping its own copy.
  // Only honoured while the category has none, so it never overwrites one.
  if (formData.get("share") === "on" && category && row.password && !shared) {
    const { error } = await writeCategoryPassword(ctx, projectId, category, row.password);
    if (error) return { ok: false, message: error.message };
    row.password = null;
  }

  const { error } = await ctx.supabase.from("project_test_accounts").insert({
    project_id: projectId,
    ...row,
    category,
    is_demo: ctx.showcase,
    created_by: ctx.userId,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: "Test account added." };
}

export async function updateTestAccount(
  accountId: string,
  projectId: string,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const row = fields(formData);
  const category = await resolveCategory(ctx, projectId, formData.get("category"));
  const shared = category ? (await categoryRow(ctx, projectId, category))?.password : null;
  if (!row.label && !row.username && !row.password && !shared) {
    return { ok: false, message: EMPTY };
  }

  const { data, error } = await ctx.supabase
    .from("project_test_accounts")
    .update({ ...row, category })
    .eq("id", accountId)
    .select("id");
  if (error) return { ok: false, message: error.message };
  if (!data?.length) return { ok: false, message: "That account no longer exists." };

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: "Test account updated." };
}

/**
 * Set (or, with an empty value, clear) a category's shared password. Every
 * account in it without its own password follows along.
 */
export async function setTestAccountCategoryPassword(
  projectId: string,
  category: string,
  password: string
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const value = clean(password);
  const { error } = await writeCategoryPassword(ctx, projectId, category, value);
  if (error) return { ok: false, message: error.message };

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: value ? "Shared password saved." : "Shared password cleared." };
}

/**
 * Rename a category: every account in it moves to the new name. Renaming onto
 * a name that already exists merges the two groups, which is what you want
 * when the rename is fixing a near-duplicate. `from` null = the uncategorised
 * accounts; `to` empty = take these accounts out of their category.
 *
 * No account's visible password may change as a side effect. When the old
 * category's shared password can't simply travel with the rename (a merge, or
 * leaving categories altogether), it's first written onto the accounts that
 * were relying on it.
 */
export async function renameTestAccountCategory(
  projectId: string,
  from: string | null,
  to: string
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const target = await resolveCategory(ctx, projectId, to);
  if (target === from) return { ok: true, message: "Category unchanged." };

  const [fromRow, targetRow] = await Promise.all([
    categoryRow(ctx, projectId, from),
    categoryRow(ctx, projectId, target),
  ]);
  // A plain rename (to a name with no settings of its own) carries the row,
  // and its password, across. Anything else leaves the password behind.
  const rowTravels = Boolean(fromRow && target && !targetRow);

  if (fromRow?.password && !rowTravels && from) {
    const { error } = await ctx.supabase
      .from("project_test_accounts")
      .update({ password: fromRow.password })
      .eq("project_id", projectId)
      .eq("is_demo", ctx.showcase)
      .eq("category", from)
      .is("password", null);
    if (error) return { ok: false, message: error.message };
  }

  // Leaving the uncategorised group INTO a category with a shared password is
  // the one move that would make blank-password accounts start showing one.
  // That's inheritance doing its job (they now belong there), so it's allowed.
  let move = ctx.supabase
    .from("project_test_accounts")
    .update({ category: target })
    .eq("project_id", projectId)
    .eq("is_demo", ctx.showcase);
  move = from === null ? move.is("category", null) : move.eq("category", from);
  const { error } = await move;
  if (error) return { ok: false, message: error.message };

  if (fromRow) {
    await (rowTravels
      ? ctx.supabase
          .from("project_test_account_categories")
          .update({ name: target })
          .eq("id", fromRow.id)
      : ctx.supabase
          .from("project_test_account_categories")
          .delete()
          .eq("id", fromRow.id));
  }

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: target ? "Category renamed." : "Category removed." };
}

export async function deleteTestAccount(
  accountId: string,
  projectId: string
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");
  const { error } = await ctx.supabase
    .from("project_test_accounts")
    .delete()
    .eq("id", accountId);
  if (error) return { ok: false, message: error.message };

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: "Test account deleted." };
}

/**
 * Index a screenshot the browser already uploaded to the bucket. The bytes
 * never pass through a server action; this only writes the row (and undoes
 * the upload if the row can't be written, so no orphaned objects).
 */
export async function addTestAccountImage(input: {
  projectId: string;
  filePath: string;
  width: number | null;
  height: number | null;
}): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");

  // The path must sit under this project's folder, so a crafted call can't
  // index someone else's object against this project.
  if (!input.filePath.startsWith(`${input.projectId}/`)) {
    return { ok: false, message: "That upload doesn't belong to this project." };
  }

  const { count } = await ctx.supabase
    .from("project_test_account_images")
    .select("id", { count: "exact", head: true })
    .eq("project_id", input.projectId);
  if ((count ?? 0) >= MAX_TEST_ACCOUNT_IMAGES) {
    await ctx.supabase.storage.from(TEST_ACCOUNTS_BUCKET).remove([input.filePath]);
    return {
      ok: false,
      message: `A project can hold ${MAX_TEST_ACCOUNT_IMAGES} screenshots.`,
    };
  }

  const { data, error } = await ctx.supabase
    .from("project_test_account_images")
    .insert({
      project_id: input.projectId,
      file_path: input.filePath,
      width: input.width,
      height: input.height,
      is_demo: ctx.showcase,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) {
    await ctx.supabase.storage.from(TEST_ACCOUNTS_BUCKET).remove([input.filePath]);
    return { ok: false, message: error.message };
  }

  revalidatePath(`/work/projects/${input.projectId}`);
  return { ok: true, message: "Screenshot attached.", id: data.id };
}

/** Delete one screenshot: the row AND the stored object, never just one. */
export async function deleteTestAccountImage(
  imageId: string,
  projectId: string
): Promise<ActionResult> {
  const stop = await blockIfReadOnly("work");
  if (stop) return stop;
  const ctx = await requireSection("work");

  // Read the path first: after the row is gone there's no way back to the object.
  const { data: image } = await ctx.supabase
    .from("project_test_account_images")
    .select("file_path")
    .eq("id", imageId)
    .maybeSingle();

  const { error } = await ctx.supabase
    .from("project_test_account_images")
    .delete()
    .eq("id", imageId);
  if (error) return { ok: false, message: error.message };

  if (image?.file_path) {
    await ctx.supabase.storage.from(TEST_ACCOUNTS_BUCKET).remove([image.file_path]);
  }

  revalidatePath(`/work/projects/${projectId}`);
  return { ok: true, message: "Screenshot removed." };
}
