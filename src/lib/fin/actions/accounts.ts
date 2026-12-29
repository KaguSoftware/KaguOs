"use server";

import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { currencyCode, dateString } from "@/lib/fin/schemas";
import { ACCOUNT_KINDS, type AccountKind } from "@/lib/fin/types";
import { refresh } from "./shared";
import { firstIssue, opt, text } from "@/lib/form-data";
import { financeWrite } from "@/lib/actions/guards";

/* Accounts: create / edit / archive. Never deleted (no DELETE policy exists). */

const accountSchema = z.object({
  name: z.string().trim().min(1, "Give the account a name.").max(120),
  kind: z.enum(ACCOUNT_KINDS as [AccountKind, ...AccountKind[]]),
  currency: currencyCode,
  opening_balance_minor: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  opening_date: dateString.nullable(),
  notes: z.string().trim().max(1000).nullable(),
});

export async function saveAccount(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;
  const id = opt(fd, "id");
  const rawOpening = text(fd, "opening_balance_minor");
  const parsed = accountSchema.safeParse({
    name: text(fd, "name"),
    kind: text(fd, "kind") || "bank",
    currency: text(fd, "currency") || "TRY",
    opening_balance_minor: rawOpening === "" ? 0 : Number(rawOpening),
    opening_date: opt(fd, "opening_date") ?? null,
    notes: opt(fd, "notes") ?? null,
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const stamp = { updated_by: ctx.userId, source: "ui" as const };
  if (id) {
    // The currency of an account with history must not change under its rows.
    const { count, error: countError } = await ctx.supabase
      .from("fin_transactions")
      .select("id", { count: "exact", head: true })
      .or(`account_id.eq.${id},counter_account_id.eq.${id}`);
    if (countError) return fail(countError);
    const { currency, ...rest } = parsed.data;
    const patch = (count ?? 0) > 0 ? rest : { ...rest, currency };
    const { error } = await ctx.supabase.from("fin_accounts").update({ ...patch, ...stamp }).eq("id", id);
    if (error) return fail(`Could not save: ${error.message}`);
    refresh();
    return { ok: true, message: (count ?? 0) > 0 ? "Account saved. Its currency is locked once it has transactions." : "Account saved.", id };
  }
  const { data, error } = await ctx.supabase
    .from("fin_accounts")
    .insert({ ...parsed.data, ...stamp, created_by: ctx.userId })
    .select("id")
    .single();
  if (error || !data) return fail(`Could not create the account: ${error?.message ?? "unknown error"}`);
  refresh();
  return { ok: true, message: "Account created.", id: data.id as string };
}

export async function setAccountArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;
  if (!z.string().uuid().safeParse(id).success) return fail("Unknown account.");
  const { error } = await ctx.supabase
    .from("fin_accounts")
    .update({ archived_at: archived ? new Date().toISOString() : null, updated_by: ctx.userId, source: "ui" })
    .eq("id", id);
  if (error) return fail(error);
  refresh();
  return { ok: true, message: archived ? "Archived. Its history stays." : "Restored." };
}
