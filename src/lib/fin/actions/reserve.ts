"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";
import { blockIfNotFinance } from "@/lib/fin/access";
import type { FinTaxReserveEntry } from "@/lib/fin/types";

/*
 * Tax reserve writes. The reserve fills itself from income through a database
 * trigger (auto_income / auto_reversal); a person only ever adds two kinds of
 * entry here: a `release` (a tax payment, negative) and a `manual` adjustment.
 * An estimate, not tax advice. Entries are immutable: undo = a reversing entry.
 */

const text = (v: FormDataEntryValue | null) => String(v ?? "").trim();
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function todayIstanbul(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

/** AmountInput submits integer minor units; anything else is refused. */
function positiveMinor(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function recordReserveEntryAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const kind = text(formData.get("kind"));
  if (kind !== "release" && kind !== "manual") {
    return { ok: false, message: "Choose what this entry is." };
  }
  const minor = positiveMinor(text(formData.get("amount_minor")));
  if (minor === null) return { ok: false, message: "Amount must be a positive number." };

  // A tax payment always leaves the reserve. A manual adjustment says which way.
  const out = kind === "release" || text(formData.get("direction")) === "decrease";
  const date = text(formData.get("entry_date")) || todayIstanbul();
  if (!DATE.test(date)) return { ok: false, message: "That date isn't valid." };

  const { error } = await ctx.supabase.from("fin_tax_reserve_ledger").insert({
    entry_date: date,
    kind,
    amount_minor: out ? -minor : minor,
    note: text(formData.get("note")) || null,
    status: "posted",
    source: "ui",
    created_by: ctx.userId,
    updated_by: ctx.userId,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/finance/reports");
  revalidatePath("/finance");
  return { ok: true, message: kind === "release" ? "Tax payment recorded." : "Adjustment recorded." };
}

/** Undoes a release or manual entry with an opposite one. Auto entries are the trigger's. */
export async function reverseReserveEntryAction(entryId: string): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const { data, error } = await ctx.supabase
    .from("fin_tax_reserve_ledger")
    .select("*")
    .eq("id", entryId)
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  const original = data as FinTaxReserveEntry | null;
  if (!original) return { ok: false, message: "Entry not found." };
  if (original.kind !== "release" && original.kind !== "manual") {
    return { ok: false, message: "Automatic entries follow the income that created them." };
  }
  if (original.status !== "posted" || original.reverses_id) {
    return { ok: false, message: "That entry can't be reversed." };
  }

  const { error: insertError } = await ctx.supabase.from("fin_tax_reserve_ledger").insert({
    entry_date: todayIstanbul(),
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
