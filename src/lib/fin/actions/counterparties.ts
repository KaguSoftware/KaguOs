"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";
import { blockIfNotFinance } from "@/lib/fin/access";
import { currencyCode, uuid } from "@/lib/fin/schemas";
import { firstIssue, opt, text } from "@/components/finance/revenue/form-utils";

const schema = z.object({
  id: uuid,
  name: z.string().trim().min(1, "A client needs a name.").max(200),
  type: z.enum(["client", "vendor", "both"]),
  tax_id: z.string().trim().max(40).nullable(),
  email: z.union([z.string().trim().email("That email address is not valid."), z.null()]),
  default_currency: currencyCode.nullable(),
  notes: z.string().trim().max(2000).nullable(),
  client_id: uuid.nullable(),
});

export async function updateCounterparty(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const parsed = schema.safeParse({
    id: text(formData, "id"),
    name: text(formData, "name"),
    type: text(formData, "type") || "client",
    tax_id: opt(formData, "tax_id") ?? null,
    email: opt(formData, "email") ?? null,
    default_currency: opt(formData, "default_currency") ?? null,
    notes: opt(formData, "notes") ?? null,
    client_id: opt(formData, "client_id") ?? null,
  });
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };

  const { id, ...fields } = parsed.data;
  const { error } = await ctx.supabase
    .from("fin_counterparties")
    .update({ ...fields, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/finance", "layout");
  return { ok: true, message: "Client saved." };
}

export async function setCounterpartyArchived(
  id: string,
  archived: boolean
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return { ok: false, message: stop.error };
  const ctx = await getSessionContext();

  const { error } = await ctx.supabase
    .from("fin_counterparties")
    .update({ archived_at: archived ? new Date().toISOString() : null, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/finance", "layout");
  return { ok: true, message: archived ? "Archived." : "Restored." };
}
