"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/actions/account";
import { confirmRecurringItem, voidTransaction } from "@/lib/fin/service";
import { guard, refresh } from "./shared";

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
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const parsed = confirmInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That amount or date isn't valid." };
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
  if (!res.ok) return { ok: false, message: res.error };
  refresh();
  return { ok: true, message: "Confirmed and posted." };
}

export async function voidPending(transactionId: string): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  if (!z.string().uuid().safeParse(transactionId).success) return { ok: false, message: "Unknown item." };
  const res = await voidTransaction(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    { transaction_id: transactionId },
    { confirm: true }
  );
  if (!res.ok) return { ok: false, message: res.error };
  refresh();
  return { ok: true, message: "Skipped. This occurrence won't be posted." };
}
