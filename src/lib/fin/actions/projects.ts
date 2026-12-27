"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";
import { blockIfNotFinance } from "@/lib/fin/access";
import { currencyCode, dateString, uuid } from "@/lib/fin/schemas";
import {
  decimalOrNull,
  firstIssue,
  minorOrNull,
  opt,
  text,
} from "@/components/finance/revenue/form-utils";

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
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const parsed = read(formData);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  if (parsed.data.contract_value_minor && !parsed.data.currency) {
    return { ok: false, message: "Pick a currency for the contract value." };
  }

  const { data, error } = await ctx.supabase
    .from("fin_projects")
    .insert({ ...parsed.data, source: "ui" })
    .select("id")
    .single();
  if (error) return { ok: false, message: error.message };

  revalidatePath("/finance", "layout");
  return { ok: true, message: "Project added.", id: data?.id };
}

export async function updateProject(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const id = text(formData, "id");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Missing project." };
  const parsed = read(formData);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  if (parsed.data.contract_value_minor && !parsed.data.currency) {
    return { ok: false, message: "Pick a currency for the contract value." };
  }

  // Invoiced, paid and outstanding only count invoices in the project's currency.
  const { data: current, error: readError } = await ctx.supabase
    .from("fin_projects")
    .select("currency")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { ok: false, message: readError.message };
  const was = (current?.currency as string | null | undefined) ?? "TRY";
  if ((parsed.data.currency ?? "TRY") !== was) {
    const { count, error: countError } = await ctx.supabase
      .from("fin_invoices")
      .select("id", { count: "exact", head: true })
      .eq("fin_project_id", id)
      .eq("currency", was)
      .neq("status", "void");
    if (countError) return { ok: false, message: countError.message };
    if ((count ?? 0) > 0) {
      return { ok: false, message: `Not saved. This project has ${was} invoices, so its currency has to stay ${was}.` };
    }
  }

  const { error } = await ctx.supabase
    .from("fin_projects")
    .update({ ...parsed.data, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/finance", "layout");
  return { ok: true, message: "Project saved." };
}

export async function setProjectArchived(id: string, archived: boolean): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();
  const { error } = await ctx.supabase
    .from("fin_projects")
    .update({ archived_at: archived ? new Date().toISOString() : null, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/finance", "layout");
  return { ok: true, message: archived ? "Archived." : "Restored." };
}
