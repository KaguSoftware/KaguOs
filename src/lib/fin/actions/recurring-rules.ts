"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";
import { blockIfNotFinance } from "@/lib/fin/access";
import { addRecurringRuleSchema, currencyCode, dateString, uuid } from "@/lib/fin/schemas";
import { addRecurringRule, reactivationPatch, todayIstanbul } from "@/lib/fin/service";
import type { FinRecurringRule } from "@/lib/fin/types";
import { firstIssue, intOr, minorOrNull, opt, text } from "@/components/finance/revenue/form-utils";

function ruleFields(fd: FormData) {
  const interval = text(fd, "interval") || "monthly";
  const anchor = text(fd, "anchor_day");
  const kdv = text(fd, "kdv_bp");
  return {
    description: text(fd, "description"),
    direction: text(fd, "direction") === "in" ? "in" : "out",
    amount_minor: minorOrNull(text(fd, "amount")) ?? undefined,
    currency: text(fd, "currency") || "TRY",
    interval,
    interval_months: interval === "custom" ? intOr(text(fd, "interval_months"), 1) : undefined,
    anchor_day: anchor ? intOr(anchor, 1) : undefined,
    next_date: text(fd, "next_date"),
    end_date: opt(fd, "end_date"),
    category_id: opt(fd, "category_id"),
    account_id: opt(fd, "account_id"),
    counterparty_id: opt(fd, "counterparty_id"),
    fin_project_id: opt(fd, "fin_project_id"),
    kdv_bp: kdv ? intOr(kdv, 0) : undefined,
    notes: opt(fd, "notes"),
  } as const;
}

export async function createRecurringRule(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const raw = { ...ruleFields(formData) };
  if (!raw.description) return { ok: false, message: "Describe what this charge is." };
  if (raw.amount_minor === undefined) return { ok: false, message: "Enter an amount above zero." };
  if (!raw.next_date) return { ok: false, message: "Pick the next charge date." };

  const parsed = addRecurringRuleSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };

  const res = await addRecurringRule(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    parsed.data,
    { confirm: true }
  );
  if (!res.ok) return { ok: false, message: res.error };
  revalidatePath("/finance", "layout");
  return { ok: true, message: "Recurring rule added.", id: res.preview ? undefined : res.ids[0] };
}

const editSchema = z.object({
  id: uuid,
  description: z.string().trim().min(1, "Describe what this charge is.").max(300),
  direction: z.enum(["in", "out"]),
  amount_minor: z.number().int().positive("Enter an amount above zero."),
  currency: currencyCode,
  interval: z.enum(["monthly", "yearly", "custom"]),
  interval_months: z.number().int().min(1).max(120),
  anchor_day: z.number().int().min(1).max(31).nullable(),
  next_date: dateString,
  end_date: dateString.nullable(),
  category_id: uuid.nullable(),
  account_id: uuid.nullable(),
  counterparty_id: uuid.nullable(),
  fin_project_id: uuid.nullable(),
  kdv_bp: z.number().int().min(0).max(10000).nullable(),
  notes: z.string().trim().max(1000).nullable(),
});

export async function updateRecurringRule(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const f = ruleFields(formData);
  const parsed = editSchema.safeParse({
    id: text(formData, "id"),
    description: f.description,
    direction: f.direction,
    amount_minor: f.amount_minor,
    currency: f.currency,
    interval: f.interval,
    interval_months: f.interval === "monthly" ? 1 : f.interval === "yearly" ? 12 : (f.interval_months ?? 1),
    anchor_day: f.anchor_day ?? null,
    next_date: f.next_date,
    end_date: f.end_date ?? null,
    category_id: f.category_id ?? null,
    account_id: f.account_id ?? null,
    counterparty_id: f.counterparty_id ?? null,
    fin_project_id: f.fin_project_id ?? null,
    kdv_bp: f.kdv_bp ?? null,
    notes: f.notes ?? null,
  });
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };

  const { id, ...fields } = parsed.data;
  const { error } = await ctx.supabase
    .from("fin_recurring_rules")
    .update({ ...fields, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/finance", "layout");
  return { ok: true, message: "Rule saved." };
}

export async function setRecurringActive(id: string, active: boolean): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();
  let patch: Record<string, unknown> = { active };
  if (active) {
    const { data, error: readError } = await ctx.supabase.from("fin_recurring_rules").select("*").eq("id", id).maybeSingle();
    if (readError) return { ok: false, message: readError.message };
    const rule = data as FinRecurringRule | null;
    if (!rule) return { ok: false, message: "Unknown rule." };
    if (rule.active) return { ok: true, message: "This rule is already active." };
    const reactivated = reactivationPatch(rule, todayIstanbul());
    if (!reactivated) return { ok: false, message: "This rule's end date has passed. Clear or move it, save, then reactivate." };
    patch = reactivated;
  }
  const { error } = await ctx.supabase
    .from("fin_recurring_rules")
    .update({ ...patch, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/finance", "layout");
  return { ok: true, message: active ? "Rule reactivated." : "Rule deactivated." };
}

export async function markRecurringVerified(id: string): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();
  const { error } = await ctx.supabase
    .from("fin_recurring_rules")
    .update({ needs_verification: false, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/finance", "layout");
  return { ok: true, message: "Marked as verified." };
}
