"use server";

import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { currencyCode, dateString, uuid } from "@/lib/fin/schemas";
import { firstIssue, minorOrNull, opt, text } from "@/lib/form-data";
import { financeWrite } from "@/lib/actions/guards";
import { refresh } from "./shared";

/** Milestones are created and edited, never deleted (Finance v2 rule 2). */
const schema = z.object({
  fin_project_id: uuid,
  name: z.string().trim().min(1, "A milestone needs a name.").max(200),
  amount_minor: z.number().int().positive().nullable(),
  currency: currencyCode.nullable(),
  due_date: dateString.nullable(),
  status: z.enum(["planned", "invoiced", "paid"]),
});

export async function saveMilestone(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const parsed = schema.safeParse({
    fin_project_id: text(formData, "fin_project_id"),
    name: text(formData, "name"),
    amount_minor: minorOrNull(text(formData, "amount")),
    currency: opt(formData, "currency") ?? null,
    due_date: opt(formData, "due_date") ?? null,
    status: text(formData, "status") || "planned",
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (parsed.data.amount_minor && !parsed.data.currency) {
    return fail("Pick a currency for the amount.");
  }

  const id = text(formData, "id");
  if (id) {
    const { error } = await ctx.supabase
      .from("fin_milestones")
      .update({ ...parsed.data, source: "ui" })
      .eq("id", id);
    if (error) return fail(error);
  } else {
    const { count } = await ctx.supabase
      .from("fin_milestones")
      .select("id", { count: "exact", head: true })
      .eq("fin_project_id", parsed.data.fin_project_id);
    const { error } = await ctx.supabase
      .from("fin_milestones")
      .insert({ ...parsed.data, sort_order: count ?? 0, source: "ui" });
    if (error) return fail(error);
  }

  refresh();
  return { ok: true, message: id ? "Milestone saved." : "Milestone added." };
}

export async function setMilestoneStatus(
  id: string,
  status: "planned" | "invoiced" | "paid"
): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;
  if (!["planned", "invoiced", "paid"].includes(status)) return fail("Unknown status.");
  const { error } = await ctx.supabase
    .from("fin_milestones")
    .update({ status, source: "ui" })
    .eq("id", id);
  if (error) return fail(error);
  refresh();
  return { ok: true, message: "Milestone updated." };
}
