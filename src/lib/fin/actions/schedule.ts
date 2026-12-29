"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/data/session";
import { fail, type ActionResult } from "@/lib/action-result";
import { revalidateBoth } from "@/lib/actions/portal-write";
import { blockIfNotFinance } from "@/lib/fin/access";
import { dateString, uuid } from "@/lib/fin/schemas";
import { isReversed, recordTransaction, reverseTransaction } from "@/lib/fin/service";
import { toMinor } from "@/lib/fin/schedule";
import { firstIssue, opt, text } from "@/lib/form-data";
import type { FinTransaction } from "@/lib/fin/types";
import { financeWrite } from "@/lib/actions/guards";
import { refresh } from "./shared";
import { todayInIstanbul } from "@/lib/utils";

/*
 * One client payment list (0096). The portal's payment schedule is the list
 * of what a client agreed to pay; Finance records the money against it.
 *
 *  - "Record payment" writes ONE posted income transaction for the payment
 *    (plan currency, TCMB rate for the day, tagged to the project and client)
 *    and marks the payment paid in the portal, linked to that transaction.
 *  - "Link" is for money already in the books: it ties the payment to the
 *    existing transaction instead of recording it twice.
 *
 * Nothing here deletes or edits a ledger row.
 */

type InstallmentRow = {
  id: string;
  plan_id: string;
  project_id: string;
  label: string | null;
  amount: number | string;
  due_on: string;
  status: string;
  paid_on: string | null;
  fin_transaction_id: string | null;
};

function refreshBoth(installment: InstallmentRow, finProjectId: string) {
  revalidatePath(`/finance/projects/${finProjectId}`);
  revalidatePath("/finance/clients");
  refresh();
  revalidateBoth(installment.project_id);
}

/** The installment, its plan and the Finance project linked to its work project. */
async function load(
  ctx: Awaited<ReturnType<typeof getSessionContext>>,
  installmentId: string,
  finProjectId: string
) {
  const { data: inst, error } = await ctx.supabase
    .from("project_payment_installments")
    .select("id, plan_id, project_id, label, amount, due_on, status, paid_on, fin_transaction_id")
    .eq("id", installmentId)
    .maybeSingle();
  if (error) return { ok: false as const, message: error.message };
  if (!inst) return { ok: false as const, message: "That payment is not on any schedule." };
  const installment = inst as InstallmentRow;

  const [{ data: plan, error: planError }, { data: project, error: projectError }] = await Promise.all([
    ctx.supabase.from("project_payment_plans").select("id, title, currency").eq("id", installment.plan_id).maybeSingle(),
    ctx.supabase.from("fin_projects").select("id, project_id, counterparty_id").eq("id", finProjectId).maybeSingle(),
  ]);
  if (planError || projectError) return { ok: false as const, message: (planError ?? projectError)!.message };
  if (!plan) return { ok: false as const, message: "The payment's plan is missing." };
  const p = project as { id: string; project_id: string | null; counterparty_id: string | null } | null;
  if (!p || p.project_id !== installment.project_id) {
    return { ok: false as const, message: "This payment belongs to a different project." };
  }
  return {
    ok: true as const,
    installment,
    plan: plan as { id: string; title: string; currency: string },
    project: p,
  };
}

const recordSchema = z.object({
  installment_id: uuid,
  fin_project_id: uuid,
  occurred_on: dateString,
  account_id: uuid.nullable(),
  category_id: uuid.nullable(),
});

/** Record a scheduled client payment as received: one income row, linked. */
export async function recordInstallmentPaymentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { stop, ctx } = await financeWrite();
  if (stop) return stop;

  const parsed = recordSchema.safeParse({
    installment_id: text(formData, "installment_id"),
    fin_project_id: text(formData, "fin_project_id"),
    occurred_on: opt(formData, "occurred_on") ?? todayInIstanbul(),
    account_id: opt(formData, "account_id") ?? null,
    category_id: opt(formData, "category_id") ?? null,
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  const loaded = await load(ctx, v.installment_id, v.fin_project_id);
  if (!loaded.ok) return fail(loaded.message);
  const { installment, plan, project } = loaded;
  if (installment.fin_transaction_id) return fail("This payment is already in the books.");
  if (installment.status === "waived") return fail("This payment was waived.");

  let categoryId = v.category_id;
  if (!categoryId) {
    const { data } = await ctx.supabase.from("fin_categories").select("id").eq("slug", "client-projects").maybeSingle();
    categoryId = (data as { id: string } | null)?.id ?? null;
  }

  let amountMinor: number;
  try {
    amountMinor = toMinor(installment.amount);
  } catch {
    return fail("The scheduled amount could not be read.");
  }

  const res = await recordTransaction(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    {
      occurred_on: v.occurred_on,
      direction: "in",
      account_id: v.account_id,
      amount_minor: amountMinor,
      currency: plan.currency,
      category_id: categoryId,
      counterparty_id: project.counterparty_id,
      fin_project_id: project.id,
      description: [plan.title, installment.label].filter(Boolean).join(" · ").slice(0, 1000),
      status: "posted",
    },
    { confirm: true }
  );
  if (!res.ok) return fail(res.error);
  if (res.preview) return fail("Nothing was recorded.");
  const txId = res.ids[0];

  const { data: linked, error } = await ctx.supabase
    .from("project_payment_installments")
    .update({ status: "paid", paid_on: installment.paid_on ?? v.occurred_on, fin_transaction_id: txId })
    .eq("id", installment.id)
    .is("fin_transaction_id", null)
    .select("id");
  if (error) {
    return fail(`The payment was recorded in the books, but the schedule could not be updated: ${error.message}. Use Link on the schedule to tie them.`);
  }
  if (!linked?.length) {
    // Someone else recorded this payment while ours was being posted: take ours back out.
    const undo = await reverseTransaction(
      ctx.supabase,
      { userId: ctx.userId, source: "ui" },
      { transaction_id: txId, reason: "This scheduled payment was already recorded", occurred_on: v.occurred_on },
      { confirm: true }
    );
    refreshBoth(installment, project.id);
    return {
      ok: false,
      message: undo.ok
        ? "This payment was already recorded by someone else. Your entry was reversed, so it counts once."
        : `This payment was already recorded, and the second entry could not be reversed: ${undo.error}. Reverse it under Transactions.`,
    };
  }
  refreshBoth(installment, project.id);
  const warn = res.warnings?.[0];
  return { ok: true, message: warn ? `Recorded. ${warn}` : "Payment recorded and marked paid." };
}

/** Tie a scheduled payment to money already in the books. */
export async function linkInstallmentAction(
  installmentId: string,
  finProjectId: string,
  transactionId: string
): Promise<ActionResult> {
  const stop = await blockIfNotFinance();
  if (stop) return fail(stop.error);
  if (![installmentId, finProjectId, transactionId].every((id) => uuid.safeParse(id).success)) {
    return fail("Unknown payment.");
  }
  const ctx = await getSessionContext();
  const loaded = await load(ctx, installmentId, finProjectId);
  if (!loaded.ok) return fail(loaded.message);
  const { installment, project } = loaded;
  if (installment.fin_transaction_id) return fail("This payment is already linked.");

  const { data, error } = await ctx.supabase.from("fin_transactions").select("*").eq("id", transactionId).maybeSingle();
  if (error) return fail(error);
  const tx = data as FinTransaction | null;
  if (!tx || tx.status !== "posted" || tx.direction !== "in" || tx.reverses_id) {
    return fail("Pick a posted incoming payment.");
  }
  if (tx.fin_project_id && tx.fin_project_id !== project.id) {
    return fail("That transaction is tagged to another project.");
  }
  const undone = await isReversed(ctx.supabase, tx.id);
  if (!undone.ok) return fail(undone.error);
  if (undone.reversed) return fail("That transaction was reversed, so it is not a payment.");
  const { count, error: countError } = await ctx.supabase
    .from("project_payment_installments")
    .select("id", { count: "exact", head: true })
    .eq("fin_transaction_id", transactionId);
  if (countError) return fail(countError);
  if ((count ?? 0) > 0) return fail("That transaction is already linked to another payment.");

  const { data: linked, error: updateError } = await ctx.supabase
    .from("project_payment_installments")
    .update({ status: "paid", paid_on: installment.paid_on ?? tx.occurred_on, fin_transaction_id: tx.id })
    .eq("id", installment.id)
    .is("fin_transaction_id", null)
    .select("id");
  if (updateError) return fail(updateError);
  if (!linked?.length) return fail("This payment is already linked.");
  if (!tx.fin_project_id) {
    // Untagged, it would be missing from the project's income and so from everyone's share of it.
    const { error: tagError } = await ctx.supabase
      .from("fin_transactions")
      .update({ fin_project_id: project.id, source: "ui", updated_by: ctx.userId })
      .eq("id", tx.id)
      .is("fin_project_id", null);
    if (tagError) {
      refreshBoth(installment, project.id);
      return fail(`Linked, but the entry could not be tagged to this project: ${tagError.message}. Set its project under Transactions.`);
    }
  }
  refreshBoth(installment, project.id);
  return { ok: true, message: "Linked to the payment in the books." };
}
