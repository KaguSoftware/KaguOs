"use server";

import {
  INVOICE_CURRENCIES,
  INSTALLMENT_STATUSES,
  PAYMENT_CADENCES,
  PAYMENT_PLAN_KINDS,
  PAYMENT_PLAN_STATUSES,
  type InstallmentStatus,
  type InvoiceCurrency,
  type PaymentCadence,
  type PaymentPlanKind,
  type PaymentPlanStatus,
} from "@/lib/types";
import type { ActionResult } from "@/lib/actions/account";
import {
  amountOf,
  countOf,
  date,
  guard,
  revalidateBoth,
  text,
} from "@/lib/actions/portal-write";
import {
  cleanCustomSchedule,
  continuedPaymentDate,
  layOutSchedule,
  MAX_PAYMENTS,
  paymentCount,
  paymentDate,
} from "@/lib/payments";
import { todayInIstanbul } from "@/lib/utils";

/**
 * Payment plans — the agreement behind the invoices (0075 §2).
 *
 * ── What "creating a plan" actually does ───────────────────────────────────
 *
 * It writes the agreement AND the payments it implies, in one go. That is the
 * feature: "twelve months at $1,200 from March" is a sentence somebody says in
 * a meeting, and the whole point of this surface is that it becomes twelve
 * dated rows without anybody typing twelve dates. Generation happens once, at
 * creation, and the rows are then ordinary editable records — because a real
 * schedule always ends up with one payment moved, one split, one waived, and a
 * plan that regenerated itself from its own parameters would eat those edits
 * every time somebody fixed a typo in the title.
 *
 * A schedule that is not a rhythm at all — a deposit here, a milestone
 * payment there — is built the same way, one `addInstallment` at a time, on
 * whatever dates were actually agreed. The cadence on the plan is then only a
 * label on how it is described.
 *
 * ── The cap ────────────────────────────────────────────────────────────────
 *
 * 120 payments. Ten years of monthly, and past it somebody has mistyped a
 * figure into a field that writes a row per unit — the one shape of mistake in
 * this file that costs more than an apology.
 *
 * Everything here goes through the same `guard()` as the milestone and invoice
 * actions: `can_write('work') OR can_write('management')`, clients refused
 * outright, showcase refused. See `portal-write.ts`.
 */

/* ── Untrusted strings, narrowed ──────────────────────────────────────────── */

function asKind(value: unknown): PaymentPlanKind | null {
  return PAYMENT_PLAN_KINDS.includes(value as PaymentPlanKind)
    ? (value as PaymentPlanKind)
    : null;
}

function asCadence(value: unknown): PaymentCadence | null {
  return PAYMENT_CADENCES.includes(value as PaymentCadence)
    ? (value as PaymentCadence)
    : null;
}

function asPlanStatus(value: unknown): PaymentPlanStatus | null {
  return PAYMENT_PLAN_STATUSES.includes(value as PaymentPlanStatus)
    ? (value as PaymentPlanStatus)
    : null;
}

function asInstallmentStatus(value: unknown): InstallmentStatus | null {
  return INSTALLMENT_STATUSES.includes(value as InstallmentStatus)
    ? (value as InstallmentStatus)
    : null;
}

function asCurrency(value: unknown): InvoiceCurrency | null {
  return INVOICE_CURRENCIES.includes(value as InvoiceCurrency)
    ? (value as InvoiceCurrency)
    : null;
}

/**
 * The typed-out schedule of a custom plan, off the wire.
 *
 * A hand-rolled POST can put anything in this field, so every step assumes the
 * worst: not JSON, not an array, elements that aren't objects, a million rows.
 * Anything that doesn't survive is dropped, and `cleanCustomSchedule` then
 * applies the same rules the form's preview used — positive amounts, real
 * dates, sorted, capped.
 */
function parseCustomRows(
  value: unknown
): { seq: number; amount: number; due_on: string; label: string | null }[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(value ?? ""));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  return cleanCustomSchedule(
    parsed.slice(0, MAX_PAYMENTS + 1).flatMap((row) => {
      if (typeof row !== "object" || row === null) return [];
      const entry = row as Record<string, unknown>;
      return [
        {
          label: typeof entry.label === "string" ? entry.label : "",
          amount:
            typeof entry.amount === "number" || typeof entry.amount === "string"
              ? entry.amount
              : 0,
          due_on: typeof entry.due_on === "string" ? entry.due_on : "",
        },
      ];
    })
  );
}

/* ── Plans ────────────────────────────────────────────────────────────────── */

/**
 * Create a plan and lay out its payments.
 *
 * The form offers two ways to say the same thing and this reconciles them:
 * an amount PER payment ("$1,200 a month"), or a TOTAL to divide ("$9,000 in
 * three"). Given both, the per-payment figure wins — it is the more specific
 * statement, and it is the one the client was quoted.
 *
 * Given neither, the plan is still created with no payments in it. That is a
 * legitimate half-step: a bespoke schedule where every payment differs gets
 * built row by row from the panel, and refusing to save the agreement until
 * somebody invents a number would just teach them to type one in.
 */
export async function createPaymentPlan(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const projectId = String(formData.get("project_id") ?? "");
  const { ctx, stop } = await guard(projectId);
  if (stop) return stop;

  const title = text(formData.get("title"), 160);
  if (!title) return { ok: false, message: "A payment plan needs a name." };

  const kind = asKind(formData.get("kind")) ?? "installments";
  const cadence = asCadence(formData.get("cadence")) ?? "monthly";
  const currency = asCurrency(formData.get("currency")) ?? "USD";
  const startsOn = date(formData.get("starts_on")) ?? todayInIstanbul();
  const endsOn = date(formData.get("ends_on"));
  const status = asPlanStatus(formData.get("status")) ?? "active";

  if (endsOn && endsOn < startsOn) {
    return { ok: false, message: "The end date is before the start date." };
  }

  const each = amountOf(formData.get("amount_each"));
  const total = amountOf(formData.get("total_amount"));

  // A custom plan brings its own rows and skips the generator entirely: there
  // is no cadence to step, which is the whole point of the kind (0078). The
  // rows arrive as JSON because they are a variable-length list of triples and
  // FormData's flat string map is a poor shape for that — parsed defensively,
  // since a hand-rolled POST could put anything in the field.
  const schedule =
    kind === "custom"
      ? parseCustomRows(formData.get("custom_rows"))
      : layOutSchedule({
          startsOn,
          cadence,
          count: paymentCount({
            count: formData.get("count"),
            startsOn,
            endsOn,
            cadence,
            kind,
          }),
          each,
          total,
        });

  if (kind === "custom" && schedule.length === 0) {
    return {
      ok: false,
      message: "Add at least one payment — a date and an amount.",
    };
  }

  const amounts = schedule.map((row) => row.amount);

  const { data: plan, error } = await ctx.supabase
    .from("project_payment_plans")
    .insert({
      project_id: projectId,
      title,
      kind,
      currency,
      // The headline figure, and only when it is true of every payment. A
      // schedule split off a total ends on an odd cent, so it has no single
      // "each" to quote and the plan says so by leaving this null.
      //
      // On a custom plan the typed rows are the only evidence — a stray
      // `amount_each` on the request is ignored rather than trusted over them,
      // because this is the number the client reads as the headline and the
      // rows underneath it would contradict it.
      amount_each:
        (kind === "custom" ? null : each) ??
        (amounts.length > 0 && new Set(amounts).size === 1 ? amounts[0] : null),
      cadence,
      // A custom plan's start and end are FACTS about its rows, not something
      // typed separately — the form never asks. Taken from the schedule so the
      // portal's "runs March → November" line is true of what is actually in
      // the table.
      starts_on: kind === "custom" ? (schedule[0]?.due_on ?? startsOn) : startsOn,
      ends_on:
        kind === "custom"
          ? (schedule[schedule.length - 1]?.due_on ?? null)
          : endsOn,
      status,
      note: text(formData.get("note"), 2000),
      visible_to_client: formData.get("visible_to_client") !== null,
      created_by: ctx.userId,
    })
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!plan) return { ok: false, message: "The plan could not be saved." };

  if (schedule.length > 0) {
    const { error: rowsError } = await ctx.supabase
      .from("project_payment_installments")
      .insert(
        schedule.map((row) => ({
          plan_id: plan.id,
          project_id: projectId,
          seq: row.seq,
          amount: row.amount,
          due_on: row.due_on,
          // Null on a generated schedule, which is what `layOutSchedule` puts
          // there — a generated payment has nothing to say that its date does
          // not already say.
          label: row.label,
        }))
      );
    // The plan itself is already saved, so this is reported rather than rolled
    // back: an agreement with no schedule under it is recoverable from the
    // panel in ten seconds, and deleting the row the producer just wrote is
    // not what they want to happen next.
    if (rowsError) {
      revalidateBoth(projectId);
      return {
        ok: false,
        message: `Plan saved, but its payments could not be laid out: ${rowsError.message}`,
      };
    }
  }

  revalidateBoth(projectId);
  return {
    ok: true,
    message:
      schedule.length === 0
        ? "Plan saved. Add its payments from the panel."
        : status === "draft"
          ? `Saved as a draft — ${schedule.length} payments laid out, none of them visible to the client yet.`
          : `Plan added — ${schedule.length} payments laid out.`,
    id: plan.id,
  };
}

export type PaymentPlanInput = {
  title: string;
  kind?: string;
  currency?: string;
  amount_each?: string;
  cadence?: string;
  starts_on?: string;
  ends_on?: string;
  status?: string;
  note?: string;
  visible_to_client?: boolean;
};

/**
 * Edit the agreement — NOT the payments under it.
 *
 * Changing a plan's start date or cadence deliberately leaves its existing
 * schedule alone. Re-laying it out would silently move dates a client has
 * already been shown, and the case where that is what somebody meant ("we're
 * pushing everything back a month") is rare enough to be worth doing payment by
 * payment, where they can see what they are moving.
 */
export async function updatePaymentPlan(
  projectId: string,
  planId: string,
  input: PaymentPlanInput
): Promise<ActionResult> {
  const { ctx, stop } = await guard(projectId);
  if (stop) return stop;

  const title = text(input.title, 160);
  if (!title) return { ok: false, message: "A payment plan needs a name." };

  const startsOn = date(input.starts_on) ?? todayInIstanbul();
  const endsOn = date(input.ends_on);
  if (endsOn && endsOn < startsOn) {
    return { ok: false, message: "The end date is before the start date." };
  }

  // The client reads this figure above the payments, so it has to be true of
  // every one still owed or paid.
  const amountEach = amountOf(input.amount_each);
  if (amountEach !== null) {
    const { data: different, error: rowsError } = await ctx.supabase
      .from("project_payment_installments")
      .select("id")
      .eq("plan_id", planId)
      .eq("project_id", projectId)
      .neq("status", "waived")
      .neq("amount", amountEach)
      .limit(1);
    if (rowsError) return { ok: false, message: rowsError.message };
    if (different.length > 0) {
      return {
        ok: false,
        message:
          "The payments below aren't all that amount. Change them first, or leave Amount each blank.",
      };
    }
  }

  const { error } = await ctx.supabase
    .from("project_payment_plans")
    .update({
      title,
      kind: asKind(input.kind) ?? "installments",
      currency: asCurrency(input.currency) ?? "USD",
      amount_each: amountEach,
      cadence: asCadence(input.cadence) ?? "monthly",
      starts_on: startsOn,
      ends_on: endsOn,
      status: asPlanStatus(input.status) ?? "active",
      note: text(input.note, 2000),
      visible_to_client: input.visible_to_client ?? true,
    })
    .eq("id", planId)
    // Belt and braces on top of RLS, same as every other write here: the policy
    // approves the UPDATE on the writer's section access alone, so without this
    // a caller could pass any plan id and edit another project's agreement.
    .eq("project_id", projectId);
  if (error) return { ok: false, message: error.message };

  revalidateBoth(projectId);
  return { ok: true, message: "Saved." };
}

export async function deletePaymentPlan(
  projectId: string,
  planId: string
): Promise<ActionResult> {
  const { ctx, stop } = await guard(projectId);
  if (stop) return stop;

  // The payments go with it, by `on delete cascade` (0075 §2b) rather than by a
  // second statement here — a half-deleted plan would leave orphaned rows that
  // the portal has no way to render.
  const { error } = await ctx.supabase
    .from("project_payment_plans")
    .delete()
    .eq("id", planId)
    .eq("project_id", projectId);
  if (error) return { ok: false, message: error.message };

  revalidateBoth(projectId);
  return { ok: true, message: "Payment plan removed." };
}

/* ── The payments themselves ──────────────────────────────────────────────── */

export type InstallmentInput = {
  label?: string;
  amount: string;
  due_on?: string;
  status?: string;
  paid_on?: string;
  note?: string;
};

export async function updateInstallment(
  projectId: string,
  installmentId: string,
  input: InstallmentInput
): Promise<ActionResult> {
  const { ctx, stop } = await guard(projectId);
  if (stop) return stop;

  const amount = amountOf(input.amount);
  if (amount === null) return { ok: false, message: "Enter an amount above zero." };
  const dueOn = date(input.due_on);
  if (!dueOn) return { ok: false, message: "A payment needs a due date." };

  const status = asInstallmentStatus(input.status) ?? "scheduled";
  const paidOn = date(input.paid_on);

  const { data: saved, error } = await ctx.supabase
    .from("project_payment_installments")
    .update({
      label: text(input.label, 160),
      amount,
      due_on: dueOn,
      status,
      // Same rule as a paid invoice and a done phase: a settled row with no
      // date is one the client cannot reconcile against their bank. Stamped
      // when missing, never overwritten.
      paid_on: status === "paid" ? (paidOn ?? todayInIstanbul()) : null,
      note: text(input.note, 2000),
    })
    .eq("id", installmentId)
    .eq("project_id", projectId)
    .select("plan_id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!saved) return { ok: false, message: "That payment is gone." };

  // Same rule as addInstallment: a headline that is no longer true of every
  // payment stops being a headline. A waived payment doesn't count either way.
  if (status !== "waived") {
    const { error: planError } = await ctx.supabase
      .from("project_payment_plans")
      .update({ amount_each: null })
      .eq("id", saved.plan_id)
      .eq("project_id", projectId)
      .neq("amount_each", amount);
    if (planError) {
      revalidateBoth(projectId);
      return {
        ok: false,
        message: `Payment saved, but the plan's headline amount could not be cleared: ${planError.message}`,
      };
    }
  }

  revalidateBoth(projectId);
  return { ok: true, message: "Saved." };
}

/**
 * "That one's landed."
 *
 * Its own action rather than a trip through the editor, because it is what
 * somebody does to this table ninety times out of a hundred — once a month,
 * per plan, while looking at a bank statement in another window.
 */
export async function markInstallmentPaid(
  projectId: string,
  installmentId: string,
  paid: boolean
): Promise<ActionResult> {
  const { ctx, stop } = await guard(projectId);
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("project_payment_installments")
    .update(
      paid
        ? { status: "paid", paid_on: todayInIstanbul() }
        : { status: "scheduled", paid_on: null }
    )
    .eq("id", installmentId)
    .eq("project_id", projectId);
  if (error) return { ok: false, message: error.message };

  revalidateBoth(projectId);
  return { ok: true, message: paid ? "Marked as paid." : "Marked as unpaid." };
}

export async function deleteInstallment(
  projectId: string,
  installmentId: string
): Promise<ActionResult> {
  const { ctx, stop } = await guard(projectId);
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("project_payment_installments")
    .delete()
    .eq("id", installmentId)
    .eq("project_id", projectId);
  if (error) return { ok: false, message: error.message };

  revalidateBoth(projectId);
  return { ok: true, message: "Payment removed." };
}

/**
 * One payment, on a date somebody chose.
 *
 * The other half of `extendPaymentPlan`. That one repeats the cadence — twelve
 * more months at the same figure — and it is the right tool for a retainer that
 * keeps running. This is for the schedule that ISN'T a rhythm: a deposit, a
 * milestone payment, an extra invoice agreed halfway through, "and another
 * $2,000 when the app store approves it". A date and an amount, nothing
 * derived, nothing generated.
 *
 * `seq` is assigned after the current last one rather than by due date, because
 * the number is an insertion order and not a ranking — a payment slotted in
 * before the others still reads correctly in the list, which is sorted by date.
 *
 * The plan's `amount_each` headline is cleared when the new payment disagrees
 * with it. Left alone it would keep advertising "$1,200 / month" on a schedule
 * that now has a $4,000 row in it, and the headline is what the client reads
 * first.
 */
export async function addInstallment(
  projectId: string,
  planId: string,
  input: InstallmentInput
): Promise<ActionResult> {
  const { ctx, stop } = await guard(projectId);
  if (stop) return stop;

  const amount = amountOf(input.amount);
  if (amount === null) return { ok: false, message: "Enter an amount above zero." };
  const dueOn = date(input.due_on);
  if (!dueOn) return { ok: false, message: "A payment needs a due date." };

  const { data: plan, error: planError } = await ctx.supabase
    .from("project_payment_plans")
    .select("id, amount_each")
    .eq("id", planId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (planError) return { ok: false, message: planError.message };
  if (!plan) return { ok: false, message: "That plan is gone." };

  const { count, error: countError } = await ctx.supabase
    .from("project_payment_installments")
    .select("id", { count: "exact", head: true })
    .eq("plan_id", planId)
    .eq("project_id", projectId);
  if (countError) return { ok: false, message: countError.message };
  if ((count ?? 0) >= MAX_PAYMENTS) {
    return {
      ok: false,
      message: `A plan holds at most ${MAX_PAYMENTS} payments.`,
    };
  }

  const { data: rows, error: rowsError } = await ctx.supabase
    .from("project_payment_installments")
    .select("seq")
    .eq("plan_id", planId)
    .eq("project_id", projectId)
    .order("seq", { ascending: false })
    .limit(1);
  if (rowsError) return { ok: false, message: rowsError.message };

  const status = asInstallmentStatus(input.status) ?? "scheduled";
  const paidOn = date(input.paid_on);

  const { error } = await ctx.supabase
    .from("project_payment_installments")
    .insert({
      plan_id: planId,
      project_id: projectId,
      seq: (rows?.[0]?.seq ?? 0) + 1,
      label: text(input.label, 160),
      amount,
      due_on: dueOn,
      status,
      paid_on: status === "paid" ? (paidOn ?? todayInIstanbul()) : null,
      note: text(input.note, 2000),
    });
  if (error) return { ok: false, message: error.message };

  // A headline that is no longer true of every payment stops being a headline.
  if (plan.amount_each !== null && Number(plan.amount_each) !== amount) {
    await ctx.supabase
      .from("project_payment_plans")
      .update({ amount_each: null })
      .eq("id", planId)
      .eq("project_id", projectId);
  }

  revalidateBoth(projectId);
  return { ok: true, message: "Payment added." };
}

/**
 * Add more payments to the end of a plan.
 *
 * The reason an open-ended retainer is possible at all. A plan with no end date
 * is laid out a year at a time — generating rows forever would put a schedule
 * in the portal stretching past the point anybody has agreed to — and this is
 * how the next year gets added when the first runs out.
 *
 * Continues from the LAST existing payment rather than from the plan's start,
 * so extending a schedule somebody has already shuffled by hand doesn't write
 * rows on top of dates that have moved.
 */
export async function extendPaymentPlan(
  projectId: string,
  planId: string,
  count: number
): Promise<ActionResult> {
  const { ctx, stop } = await guard(projectId);
  if (stop) return stop;

  const howMany = countOf(count, 60);
  if (howMany === null) return { ok: false, message: "How many payments?" };

  const { data: plan, error: planError } = await ctx.supabase
    .from("project_payment_plans")
    .select("id, cadence, amount_each, starts_on")
    .eq("id", planId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (planError) return { ok: false, message: planError.message };
  if (!plan) return { ok: false, message: "That plan is gone." };

  const { data: rows, error: rowsError } = await ctx.supabase
    .from("project_payment_installments")
    .select("seq, amount, due_on")
    .eq("plan_id", planId)
    .eq("project_id", projectId)
    .order("due_on", { ascending: false })
    .order("seq", { ascending: false });
  if (rowsError) return { ok: false, message: rowsError.message };
  if (rows.length + howMany > MAX_PAYMENTS) {
    return {
      ok: false,
      message: `A plan holds at most ${MAX_PAYMENTS} payments, and this one has ${rows.length}.`,
    };
  }

  const last = rows[0];
  const cadence = (plan.cadence as PaymentCadence) ?? "monthly";
  const amount =
    (plan.amount_each === null || plan.amount_each === undefined
      ? null
      : Number(plan.amount_each)) ??
    (last ? Number(last.amount) : null);
  if (!amount || amount <= 0) {
    return {
      ok: false,
      message: "This plan has no per-payment amount to repeat — add one by hand.",
    };
  }

  // Not `last.seq`: a payment added later with an earlier date can hold the
  // highest number.
  const startSeq = Math.max(0, ...rows.map((row) => row.seq)) + 1;

  const { error } = await ctx.supabase
    .from("project_payment_installments")
    .insert(
      Array.from({ length: howMany }, (_unused, index) => ({
        plan_id: planId,
        project_id: projectId,
        seq: startSeq + index,
        amount,
        // On an empty plan the start date itself is the first payment.
        due_on: last
          ? continuedPaymentDate(plan.starts_on, last.due_on, cadence, index + 1)
          : paymentDate(plan.starts_on, cadence, index),
      }))
    );
  if (error) return { ok: false, message: error.message };

  revalidateBoth(projectId);
  return {
    ok: true,
    message: `${howMany} more ${howMany === 1 ? "payment" : "payments"} scheduled.`,
  };
}
