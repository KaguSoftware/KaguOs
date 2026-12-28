"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { dateString, uuid } from "@/lib/fin/schemas";
import { firstIssue, minorOrNull, opt, text } from "@/lib/form-data";
import { financeWrite } from "@/lib/actions/guards";
import { todayInIstanbul } from "@/lib/utils";

/*
 * Per-project shares and payouts (0096).
 *
 *  - A share is one person's cut of one project, in basis points. Created and
 *    edited, never deleted: turn it off instead (it then earns nothing, and
 *    what was already paid stays visible).
 *  - A payout is money paid to a person for a project: a posted
 *    'project_payout' row in fin_partner_ledger, stored NEGATIVE (it lowers
 *    what the company owes them). Corrected by reversing, like every ledger row.
 *  - A person is a fin_partners row. Someone who is paid per project but holds
 *    no company-wide share is added with a 0% profit share.
 */

/** "12.5" -> 1250. Two decimals at most; anything else is null. */
function percentToBp(raw: string): number | null {
  const s = raw.replace(",", ".").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  const bp = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return bp <= 10000 ? bp : null;
}

function refreshPayouts(projectId?: string) {
  revalidatePath("/finance/payouts");
  if (projectId) revalidatePath(`/finance/projects/${projectId}`);
}

// ---------------------------------------------------------------------------

const shareSchema = z.object({
  fin_project_id: uuid,
  partner_id: uuid,
  share_bp: z.number().int().min(0).max(10000),
  active: z.boolean(),
  notes: z.string().max(500).nullable(),
});

/** Set a person's share of a project (one row per person per project). */
export async function saveProjectShareAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const bp = percentToBp(text(formData, "share_percent"));
  if (bp === null) return fail("Share must be a percentage from 0 to 100.");
  const parsed = shareSchema.safeParse({
    fin_project_id: text(formData, "fin_project_id"),
    partner_id: text(formData, "partner_id"),
    share_bp: bp,
    active: text(formData, "active") !== "off",
    notes: opt(formData, "notes") ?? null,
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  const { data: existing, error: readError } = await ctx.supabase
    .from("fin_project_shares")
    .select("id")
    .eq("fin_project_id", v.fin_project_id)
    .eq("partner_id", v.partner_id)
    .maybeSingle();
  if (readError) return fail(readError);

  const write = existing
    ? ctx.supabase
        .from("fin_project_shares")
        .update({ share_bp: v.share_bp, active: v.active, notes: v.notes, source: "ui", updated_by: ctx.userId })
        .eq("id", (existing as { id: string }).id)
    : ctx.supabase
        .from("fin_project_shares")
        .insert({ ...v, source: "ui", created_by: ctx.userId, updated_by: ctx.userId });
  const { error } = await write;
  if (error) {
    // The cap trigger: active shares on one project may not pass 100%.
    return { ok: false, message: error.code === "23514" ? "Shares on this project would add up to more than 100%." : error.message };
  }
  refreshPayouts(v.fin_project_id);
  return { ok: true, message: "Share saved." };
}

/** What the project's shares are a cut of: its income, or income less direct costs. */
export async function setPayoutBasisAction(projectId: string, basis: string): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;
  if (!uuid.safeParse(projectId).success) return fail("Unknown project.");
  if (basis !== "revenue" && basis !== "profit") return fail("Choose income or profit.");
  const { error } = await ctx.supabase
    .from("fin_projects")
    .update({ payout_basis: basis, source: "ui", updated_by: ctx.userId })
    .eq("id", projectId);
  if (error) return fail(error);
  refreshPayouts(projectId);
  return { ok: true, message: basis === "profit" ? "Shares now come out of profit." : "Shares now come out of income." };
}

const payoutSchema = z.object({
  fin_project_id: uuid,
  partner_id: uuid,
  amount_minor: z.number().int().positive(),
  entry_date: dateString,
  note: z.string().max(500).nullable(),
});

/** Record money paid to a person for their share of a project (TRY). */
export async function recordProjectPayoutAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const parsed = payoutSchema.safeParse({
    fin_project_id: text(formData, "fin_project_id"),
    partner_id: text(formData, "partner_id"),
    amount_minor: minorOrNull(text(formData, "amount")),
    entry_date: opt(formData, "entry_date") ?? todayInIstanbul(),
    note: opt(formData, "note") ?? null,
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  const { error } = await ctx.supabase.from("fin_partner_ledger").insert({
    partner_id: v.partner_id,
    fin_project_id: v.fin_project_id,
    entry_date: v.entry_date,
    kind: "project_payout",
    amount_minor: -v.amount_minor,
    note: v.note,
    status: "posted",
    source: "ui",
    created_by: ctx.userId,
    updated_by: ctx.userId,
  });
  if (error) return fail(error);
  refreshPayouts(v.fin_project_id);
  return { ok: true, message: "Payout recorded." };
}

const personSchema = z.object({
  name: z.string().trim().min(1, "Give the person a name.").max(120),
  notes: z.string().max(500).nullable(),
});

/** Someone paid per project who holds no company-wide share: a 0% partner row. */
export async function addPayeeAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;
  const parsed = personSchema.safeParse({ name: text(formData, "name"), notes: opt(formData, "notes") ?? null });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { data, error } = await ctx.supabase
    .from("fin_partners")
    .insert({ ...parsed.data, profit_share_bp: 0, active: true, source: "ui", created_by: ctx.userId, updated_by: ctx.userId })
    .select("id")
    .single();
  if (error || !data) return fail(error?.message ?? "Could not add the person.");
  refreshPayouts();
  revalidatePath("/finance/partners");
  return { ok: true, message: "Person added.", id: (data as { id: string }).id };
}
