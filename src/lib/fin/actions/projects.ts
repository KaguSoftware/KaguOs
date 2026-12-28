"use server";

import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { currencyCode, dateString, uuid } from "@/lib/fin/schemas";
import {
  decimalOrNull,
  firstIssue,
  minorOrNull,
  opt,
  text,
} from "@/lib/form-data";
import { financeWrite } from "@/lib/actions/guards";
import { refresh } from "./shared";

const projectFields = z.object({
  name: z.string().trim().min(1, "A project needs a name.").max(200),
  counterparty_id: uuid.nullable(),
  project_id: uuid.nullable(),
  contract_value_minor: z.number().int().positive().nullable(),
  currency: currencyCode.nullable(),
  start_date: dateString.nullable(),
  end_date: dateString.nullable(),
  status: z.enum(["active", "paused", "done", "cancelled"]),
  billing_model: z.enum(["fixed", "milestone", "retainer", "hourly"]),
  hours: z.number().min(0).max(1_000_000).nullable(),
  notes: z.string().trim().max(2000).nullable(),
});

function read(fd: FormData) {
  const contract = minorOrNull(text(fd, "contract_value"));
  return projectFields.safeParse({
    name: text(fd, "name"),
    counterparty_id: opt(fd, "counterparty_id") ?? null,
    project_id: opt(fd, "project_id") ?? null,
    contract_value_minor: contract,
    currency: opt(fd, "currency") ?? null,
    start_date: opt(fd, "start_date") ?? null,
    end_date: opt(fd, "end_date") ?? null,
    status: text(fd, "status") || "active",
    billing_model: text(fd, "billing_model") || "fixed",
    hours: decimalOrNull(text(fd, "hours")),
    notes: opt(fd, "notes") ?? null,
  });
}

export async function createProject(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const parsed = read(formData);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (parsed.data.contract_value_minor && !parsed.data.currency) {
    return fail("Pick a currency for the contract value.");
  }

  const { data, error } = await ctx.supabase
    .from("fin_projects")
    .insert({ ...parsed.data, source: "ui" })
    .select("id")
    .single();
  if (error) return fail(error);

  refresh();
  return { ok: true, message: "Project added.", id: data?.id };
}

export async function updateProject(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const id = text(formData, "id");
  if (!uuid.safeParse(id).success) return fail("Missing project.");
  const parsed = read(formData);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (parsed.data.contract_value_minor && !parsed.data.currency) {
    return fail("Pick a currency for the contract value.");
  }

  // Invoiced, paid and outstanding only count invoices in the project's currency.
  const { data: current, error: readError } = await ctx.supabase
    .from("fin_projects")
    .select("currency")
    .eq("id", id)
    .maybeSingle();
  if (readError) return fail(readError);
  const was = (current?.currency as string | null | undefined) ?? "TRY";
  if ((parsed.data.currency ?? "TRY") !== was) {
    const { count, error: countError } = await ctx.supabase
      .from("fin_invoices")
      .select("id", { count: "exact", head: true })
      .eq("fin_project_id", id)
      .eq("currency", was)
      .neq("status", "void");
    if (countError) return fail(countError);
    if ((count ?? 0) > 0) {
      return fail(`Not saved. This project has ${was} invoices, so its currency has to stay ${was}.`);
    }
  }

  const { error } = await ctx.supabase
    .from("fin_projects")
    .update({ ...parsed.data, source: "ui" })
    .eq("id", id);
  if (error) return fail(error);

  refresh();
  return { ok: true, message: "Project saved." };
}

export async function setProjectArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;
  const { error } = await ctx.supabase
    .from("fin_projects")
    .update({ archived_at: archived ? new Date().toISOString() : null, source: "ui" })
    .eq("id", id);
  if (error) return fail(error);
  refresh();
  return { ok: true, message: archived ? "Archived." : "Restored." };
}
