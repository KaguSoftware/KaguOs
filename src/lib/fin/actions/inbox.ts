"use server";

import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { confirmRecurringItem, voidTransaction } from "@/lib/fin/service";
import { refresh } from "./shared";
import { financeWrite } from "@/lib/actions/guards";

const confirmInput = z.object({
  transactionId: z.string().uuid(),
  amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Pending recurring item → posted, optionally with an edited amount / date. */
export async function confirmPending(input: {
  transactionId: string;
  amountMinor?: number;
  occurredOn?: string;
}): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop || !ctx) return stop;
  const parsed = confirmInput.safeParse(input);
  if (!parsed.success) return fail("That amount or date isn't valid.");
  const res = await confirmRecurringItem(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    {
      transaction_id: parsed.data.transactionId,
      amount_minor: parsed.data.amountMinor,
      occurred_on: parsed.data.occurredOn,
    },
    { confirm: true }
  );
  if (!res.ok) return fail(res.error);
  refresh();
  return { ok: true, message: "Confirmed and posted." };
}

export async function voidPending(transactionId: string): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop || !ctx) return stop;
  if (!z.string().uuid().safeParse(transactionId).success) return fail("Unknown item.");
  const res = await voidTransaction(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    { transaction_id: transactionId },
    { confirm: true }
  );
  if (!res.ok) return fail(res.error);
  refresh();
  return { ok: true, message: "Skipped. This occurrence won't be posted." };
}
