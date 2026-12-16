"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/actions/account";
import { currencyCode, dateString } from "@/lib/fin/schemas";
import { firstIssue, guard, refresh } from "./shared";

/*
 * fin_settings is a config table: plain RLS update (source 'ui'), no ledger
 * semantics. The audit trigger records who changed what.
 */

const reminder = z.object({ enabled: z.boolean(), day: z.number().int().min(1).max(31) });

const settingsSchema = z.object({
  enabled_currencies: z
    .array(currencyCode)
    .min(1, "Keep at least one currency enabled.")
    .max(8)
    .refine((c) => c.includes("TRY"), "TRY is the reporting currency and stays enabled."),
  default_kdv_bp: z.number().int().min(0).max(10000),
  tax_reserve_bp: z.number().int().min(0).max(10000),
  fiscal_year_start_month: z.number().int().min(1).max(12),
  kdv_declared_through: dateString.nullable(),
  reminders: z.object({
    kdv: reminder,
    gecici: reminder,
    income_tax: reminder.extend({ month: z.number().int().min(1).max(12) }),
  }),
});

export type SettingsInput = z.input<typeof settingsSchema>;

export async function saveSettings(input: SettingsInput): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const { error } = await ctx.supabase
    .from("fin_settings")
    .update({ ...parsed.data, updated_by: ctx.userId, source: "ui" })
    .eq("singleton", true);
  if (error) return { ok: false, message: `Could not save settings: ${error.message}` };
  refresh();
  return { ok: true, message: "Settings saved." };
}
