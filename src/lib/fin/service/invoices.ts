import { kurFarki } from "../fx";
import { fromNet } from "../kdv";
import {
  recordInvoicePaymentSchema,
  recordInvoiceSchema,
  type RecordInvoiceInput,
  type RecordInvoicePaymentInput,
} from "../schemas";
import type { FinInvoice, FinInvoicePayment, FinMilestone, FinTransaction } from "../types";
import { dbFail, fail, insertStamp, updateStamp, type Actor, type FinDb, type WriteOptions, type WriteResult } from "./common";
import { buildTransactionRow, isReversed, resolveFx } from "./transactions";

/** Next free "KG-YYYY-NNNN" for the issue year. Preview shows the number it would take. */
export async function nextInternalNumber(db: FinDb, year: string): Promise<string> {
  const prefix = `KG-${year}-`;
  const { data } = await db.from("fin_invoices").select("internal_number").like("internal_number", `${prefix}%`);
  let max = 0;
  for (const r of (data ?? []) as { internal_number: string }[]) {
    const n = Number(r.internal_number.slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

async function defaultKdvBp(db: FinDb): Promise<number> {
  const { data, error } = await db.from("fin_settings").select("default_kdv_bp").limit(1);
  if (error) console.error("fin_settings unreadable, using 20% KDV:", error.message);
  const v = (data as { default_kdv_bp: number }[] | null)?.[0]?.default_kdv_bp;
  return typeof v === "number" ? v : 2000;
}

export async function recordInvoice(
  db: FinDb,
  actor: Actor,
  input: RecordInvoiceInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const parsed = recordInvoiceSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "));
  const v = parsed.data;

  if (v.due_date && v.due_date < v.issue_date) return fail("due_date cannot be before issue_date.");

  const kdvBp = v.kdv_bp ?? (await defaultKdvBp(db));
  const split = fromNet(v.net_minor, kdvBp);
  const fx = await resolveFx(db, {
    date: v.issue_date,
    currency: v.currency,
    amountMinor: split.gross,
    override: v.fx_rate_override,
    reason: v.fx_override_reason,
    persist: confirm,
  });
  if (!fx.ok) return fail(fx.error);

  let milestones: FinMilestone[] = [];
  if (v.milestone_ids?.length) {
    const { data, error } = await db.from("fin_milestones").select("*").in("id", v.milestone_ids);
    if (error) return dbFail("Could not read milestones", error);
    milestones = (data ?? []) as FinMilestone[];
    if (milestones.length !== new Set(v.milestone_ids).size) return fail("One or more milestones were not found.");
    const bad = milestones.find((m) => m.status !== "planned");
    if (bad) return fail(`Milestone "${bad.name}" is already ${bad.status}.`);
  }

  const internalNumber = v.internal_number ?? (await nextInternalNumber(db, v.issue_date.slice(0, 4)));
  if (v.internal_number) {
    const { data: dup } = await db.from("fin_invoices").select("id").eq("internal_number", internalNumber).limit(1);
    if (dup && dup.length > 0) return fail(`Invoice number ${internalNumber} already exists.`);
  }

  const row: Record<string, unknown> = {
    internal_number: internalNumber,
    official_number: v.official_number ?? null,
    counterparty_id: v.counterparty_id ?? null,
    fin_project_id: v.fin_project_id ?? null,
    issue_date: v.issue_date,
    due_date: v.due_date ?? null,
    currency: v.currency,
    net_minor: split.net,
    kdv_bp: kdvBp,
    kdv_minor: split.kdv,
    gross_minor: split.gross,
    fx_rate: fx.fx.fx_rate,
    fx_rate_date: fx.fx.fx_rate_date,
    fx_source: fx.fx.fx_source,
    gross_try_minor: fx.fx.amount_try_minor,
    status: v.status,
    notes: v.notes ?? null,
    ...insertStamp(actor),
  };

  const plan = { invoice: row, milestones_to_link: milestones.map((m) => ({ id: m.id, name: m.name, to: "invoiced" })) };
  if (!confirm) return { ok: true, preview: true, plan: { ...plan }, warnings: fx.warnings };

  const { data, error } = await db.from("fin_invoices").insert(row).select().single();
  if (error || !data) return dbFail("Could not record the invoice", error);
  const invoice = data as FinInvoice;
  for (const m of milestones) {
    const { error: mErr } = await db
      .from("fin_milestones")
      .update({ status: "invoiced", invoice_id: invoice.id, ...updateStamp(actor) })
      .eq("id", m.id);
    if (mErr) return dbFail(`Invoice ${invoice.internal_number} was created, but linking milestone "${m.name}" failed`, mErr);
  }
  return { ok: true, preview: false, ids: [invoice.id], record: { ...invoice }, warnings: fx.warnings };
}

type PaymentAllocationPlan = {
  invoice_id: string;
  internal_number: string;
  amount_minor: number;
  currency: string;
  invoice_fx_rate: string | null;
  payment_fx_rate: string | null;
  kur_farki_try_minor: number | null;
  outstanding_before_minor: number;
  outstanding_after_minor: number;
  invoice_status_after: string;
};

/** The one value they all have, or null when they differ. */
function shared<T>(values: T[]): T | null {
  return values.every((x) => x === values[0]) ? (values[0] ?? null) : null;
}

/**
 * Allocate a posted incoming transaction (existing, or created here) to one or
 * more invoices. Allocations are in the INVOICE currency, which must equal the
 * payment's currency. Kur farkı is computed per allocation for non-TRY.
 */
export async function recordInvoicePayment(
  db: FinDb,
  actor: Actor,
  input: RecordInvoicePaymentInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const parsed = recordInvoicePaymentSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "));
  const v = parsed.data;

  const ids = v.allocations.map((a) => a.invoice_id);
  if (new Set(ids).size !== ids.length) return fail("List each invoice once in allocations.");

  const { data: invData, error: invErr } = await db.from("fin_invoices").select("*").in("id", ids);
  if (invErr) return dbFail("Could not read invoices", invErr);
  const invoices = (invData ?? []) as FinInvoice[];
  if (invoices.length !== ids.length) return fail("One or more invoices were not found.");

  const { data: payData, error: payErr } = await db
    .from("fin_invoice_payments")
    .select("*")
    .in("invoice_id", ids)
    .eq("status", "active");
  if (payErr) return dbFail("Could not read existing payments", payErr);
  const paidBy = new Map<string, number>();
  for (const p of (payData ?? []) as FinInvoicePayment[]) paidBy.set(p.invoice_id, (paidBy.get(p.invoice_id) ?? 0) + p.amount_minor);

  const currency = invoices[0].currency;
  const projectId = shared(invoices.map((i) => i.fin_project_id));
  const warnings: string[] = [];

  // The payment transaction: existing or to-be-created.
  let tx: FinTransaction | null = null;
  let newTxRow: Record<string, unknown> | null = null;
  let txAmount: number;
  let txAllocatedAlready = 0;
  if (v.transaction_id) {
    const { data, error } = await db.from("fin_transactions").select("*").eq("id", v.transaction_id).maybeSingle();
    if (error) return dbFail("Could not read the transaction", error);
    if (!data) return fail("Transaction not found.");
    tx = data as FinTransaction;
    if (tx.status !== "posted") return fail(`The payment transaction must be posted (it is ${tx.status}).`);
    if (tx.direction !== "in") return fail("The payment transaction must be an incoming ('in') transaction.");
    // Both cancel out in the books, so neither is money a client paid.
    if (tx.reverses_id) return fail("That transaction is a reversal, not a payment.");
    const undone = await isReversed(db, tx.id);
    if (!undone.ok) return undone;
    if (undone.reversed) return fail("That transaction was reversed, so it cannot pay an invoice.");
    txAmount = tx.amount_minor;
    const { data: prior, error: priorErr } = await db
      .from("fin_invoice_payments")
      .select("amount_minor")
      .eq("transaction_id", tx.id)
      .eq("status", "active");
    // Read as "nothing allocated yet", a failure here would allocate the same money twice.
    if (priorErr) return dbFail("Could not read what this payment already covers", priorErr);
    txAllocatedAlready = ((prior ?? []) as { amount_minor: number }[]).reduce((s, r) => s + r.amount_minor, 0);
  } else {
    const nt = v.new_transaction!;
    // What the caller left out comes from the invoice, as on the pay screen. Without
    // the project the money earns nobody a share of it; without the KDV rate the
    // tax counts as income.
    const invoiceKdv = shared(invoices.map((i) => i.kdv_bp));
    const built = await buildTransactionRow(
      db,
      actor,
      {
        ...nt,
        status: "posted",
        counterparty_id: nt.counterparty_id ?? invoices[0].counterparty_id,
        fin_project_id: nt.fin_project_id ?? projectId,
        kdv_bp: nt.kdv_bp ?? (nt.amount_includes_kdv ? invoiceKdv : null),
      },
      confirm,
      "in"
    );
    if (!built.ok) return built;
    if (built.row.status !== "posted") return fail("The payment transaction must be posted.");
    newTxRow = built.row;
    txAmount = built.row.amount_minor as number;
    warnings.push(...built.warnings);
  }
  const txCurrency = tx ? tx.currency : (newTxRow!.currency as string);
  const txRate = tx ? tx.fx_rate : (newTxRow!.fx_rate as string | null);

  if (invoices.some((i) => i.currency !== currency)) return fail("Allocate to invoices of one currency per payment.");
  if (txCurrency !== currency) {
    return fail(
      `The payment is in ${txCurrency} but the invoice is in ${currency}. Record the payment in the invoice's currency.`
    );
  }

  const total = v.allocations.reduce((s, a) => s + a.amount_minor, 0);
  if (total > txAmount - txAllocatedAlready) {
    return fail(`Allocations total ${total} but only ${txAmount - txAllocatedAlready} of the payment is unallocated (minor units).`);
  }

  const allocPlans: PaymentAllocationPlan[] = [];
  for (const a of v.allocations) {
    const inv = invoices.find((i) => i.id === a.invoice_id)!;
    if (inv.status === "void") return fail(`Invoice ${inv.internal_number} is void.`);
    const outstanding = inv.gross_minor - (paidBy.get(inv.id) ?? 0);
    if (outstanding <= 0) return fail(`Invoice ${inv.internal_number} is already fully paid.`);
    if (a.amount_minor > outstanding) {
      return fail(`Allocation to ${inv.internal_number} (${a.amount_minor}) exceeds its outstanding ${outstanding} (minor units).`);
    }
    let kur: number | null = null;
    if (currency !== "TRY" && inv.fx_rate && txRate) kur = kurFarki(a.amount_minor, inv.fx_rate, txRate);
    else if (currency !== "TRY") warnings.push(`No FX rate on ${inv.internal_number} or the payment; kur farkı not computed.`);
    const after = outstanding - a.amount_minor;
    allocPlans.push({
      invoice_id: inv.id,
      internal_number: inv.internal_number,
      amount_minor: a.amount_minor,
      currency,
      invoice_fx_rate: currency === "TRY" ? null : inv.fx_rate,
      payment_fx_rate: currency === "TRY" ? null : txRate,
      kur_farki_try_minor: kur,
      outstanding_before_minor: outstanding,
      outstanding_after_minor: after,
      invoice_status_after: after === 0 ? "paid" : "partially_paid",
    });
  }

  // Money already in the books but on no project belongs to the invoice's.
  const tagProjectId = tx && !tx.fin_project_id ? projectId : null;
  const plan = {
    new_transaction: newTxRow,
    transaction_id: tx?.id ?? null,
    ...(tagProjectId ? { tag_transaction_with_project_id: tagProjectId } : {}),
    allocations: allocPlans,
    kur_farki_total_try_minor: allocPlans.reduce((s, a) => s + (a.kur_farki_try_minor ?? 0), 0),
  };
  if (!confirm) return { ok: true, preview: true, plan: { ...plan }, warnings };

  const created: string[] = [];
  let txId = tx?.id ?? "";
  if (newTxRow) {
    const { data, error } = await db.from("fin_transactions").insert(newTxRow).select().single();
    if (error || !data) return dbFail("Could not record the payment transaction", error);
    txId = data.id as string;
    created.push(txId);
  }

  const payIds: string[] = [];
  for (const a of allocPlans) {
    const { data, error } = await db
      .from("fin_invoice_payments")
      .insert({
        invoice_id: a.invoice_id,
        transaction_id: txId,
        amount_minor: a.amount_minor,
        invoice_fx_rate: a.invoice_fx_rate,
        payment_fx_rate: a.payment_fx_rate,
        kur_farki_try_minor: a.kur_farki_try_minor,
        status: "active",
        ...insertStamp(actor),
      })
      .select()
      .single();
    if (error || !data) return dbFail(`Could not allocate to ${a.internal_number} (transaction ${txId} exists; retry with transaction_id)`, error);
    payIds.push(data.id as string);

    const { error: sErr } = await db
      .from("fin_invoices")
      .update({ status: a.invoice_status_after, ...updateStamp(actor) })
      .eq("id", a.invoice_id);
    if (sErr) return dbFail(`Allocated, but could not update ${a.internal_number}'s status`, sErr);
    if (a.invoice_status_after === "paid") {
      const { error: mErr } = await db
        .from("fin_milestones")
        .update({ status: "paid", ...updateStamp(actor) })
        .eq("invoice_id", a.invoice_id);
      if (mErr) return dbFail(`Invoice ${a.internal_number} is paid, but its milestones could not be updated`, mErr);
    }
  }
  if (tagProjectId) {
    const { error } = await db
      .from("fin_transactions")
      .update({ fin_project_id: tagProjectId, ...updateStamp(actor) })
      .eq("id", txId)
      .is("fin_project_id", null);
    if (error) warnings.push(`The payment was allocated, but not tagged to the invoice's project: ${error.message}`);
  }
  return {
    ok: true,
    preview: false,
    ids: [...created, ...payIds],
    record: { ...plan, transaction_id: txId, new_transaction: undefined },
    warnings,
  };
}
