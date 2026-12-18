"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/actions/account";
import { firstIssue, guard, intField, opt, refresh, text } from "./shared";

/* Categories: a tree. Create / edit / archive, never delete. */

const categorySchema = z.object({
  name: z.string().trim().min(1, "Give the category a name.").max(120),
  kind: z.enum(["income", "expense", "transfer", "equity"]),
  parent_id: z.string().uuid().nullable(),
  sort_order: z.number().int().min(0).max(100000),
  // Expense categories only. Null = take the parent's group (else "other").
  expense_group: z.enum(["company_fee", "subscription", "other"]).nullable(),
});

export async function saveCategory(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const id = opt(fd, "id");
  const parsed = categorySchema.safeParse({
    name: text(fd, "name"),
    kind: text(fd, "kind") || "expense",
    parent_id: opt(fd, "parent_id") ?? null,
    sort_order: intField(fd, "sort_order") ?? 0,
    expense_group: opt(fd, "expense_group") ?? null,
  });
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  if (parsed.data.kind !== "expense") parsed.data.expense_group = null;
  if (id && parsed.data.parent_id === id) return { ok: false, message: "A category can't be its own parent." };
  const stamp = { updated_by: ctx.userId, source: "ui" as const };
  if (id) {
    const { error } = await ctx.supabase.from("fin_categories").update({ ...parsed.data, ...stamp }).eq("id", id);
    if (error) return { ok: false, message: `Could not save: ${error.message}` };
    refresh();
    return { ok: true, message: "Category saved.", id };
  }
  const { data, error } = await ctx.supabase
    .from("fin_categories")
    .insert({ ...parsed.data, ...stamp, created_by: ctx.userId })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: `Could not create the category: ${error?.message ?? "unknown error"}` };
  refresh();
  return { ok: true, message: "Category created.", id: data.id as string };
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  if (!z.string().uuid().safeParse(id).success) return { ok: false, message: "Unknown category." };
  const { error } = await ctx.supabase
    .from("fin_categories")
    .update({ archived_at: archived ? new Date().toISOString() : null, updated_by: ctx.userId, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true, message: archived ? "Archived. Past entries keep it." : "Restored." };
}
