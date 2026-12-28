"use server";

import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/action-result";
import type { FinTaxReserveEntry } from "@/lib/fin/types";
import { financeWrite } from "@/lib/actions/guards";
import { minorOrNull, text } from "@/lib/form-data";
import { todayInIstanbul } from "@/lib/utils";

/*
 * Tax reserve writes. The reserve fills itself from income through a database
 * trigger (auto_income / auto_reversal); a person only ever adds two kinds of
 * entry here: a `release` (a tax payment, negative) and a `manual` adjustment.
 * An estimate, not tax advice. Entries are immutable: undo = a reversing entry.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function recordReserveEntryAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const kind = text(formData, "kind");
  if (kind !== "release" && kind !== "manual") {
    return fail("Choose what this entry is.");
  }
  const minor = minorOrNull(text(formData, "amount_minor"));
  if (minor === null) return fail("Amount must be a positive number.");

  // A tax payment always leaves the reserve. A manual adjustment says which way.
  const out = kind === "release" || text(formData, "direction") === "decrease";
  const date = text(formData, "entry_date") || todayInIstanbul();
  if (!DATE.test(date)) return fail("That date isn't valid.");

  const { error } = await ctx.supabase.from("fin_tax_reserve_ledger").insert({
    entry_date: date,
    kind,
    amount_minor: out ? -minor : minor,
    note: text(formData, "note") || null,
    status: "posted",
    source: "ui",
    created_by: ctx.userId,
    updated_by: ctx.userId,
  });
  if (error) return fail(error);

  revalidatePath("/finance/reports");
  revalidatePath("/finance");
  return { ok: true, message: kind === "release" ? "Tax payment recorded." : "Adjustment recorded." };
}

/** Undoes a release or manual entry with an opposite one. Auto entries are the trigger's. */
export async function reverseReserveEntryAction(entryId: string): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const { data, error } = await ctx.supabase
    .from("fin_tax_reserve_ledger")
    .select("*")
    .eq("id", entryId)
    .maybeSingle();
  if (error) return fail(error);
  const original = data as FinTaxReserveEntry | null;
  if (!original) return fail("Entry not found.");
  if (original.kind !== "release" && original.kind !== "manual") {
    return fail("Automatic entries follow the income that created them.");
  }
  if (original.status !== "posted" || original.reverses_id) {
    return fail("That entry can't be reversed.");
  }

  const { error: insertError } = await ctx.supabase.from("fin_tax_reserve_ledger").insert({
    entry_date: todayInIstanbul(),
    kind: "manual",
    amount_minor: -original.amount_minor,
    note: `Reversal${original.note ? `: ${original.note}` : ""}`.slice(0, 500),
    status: "posted",
    reverses_id: original.id,
    source: "ui",
    created_by: ctx.userId,
    updated_by: ctx.userId,
  });
  if (insertError) {
    return {
      ok: false,
      message: insertError.code === "23505" ? "That entry was already reversed." : insertError.message,
    };
  }

  revalidatePath("/finance/reports");
  revalidatePath("/finance");
  return { ok: true, message: "Entry reversed." };
}
