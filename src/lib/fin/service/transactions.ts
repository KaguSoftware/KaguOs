import { fromGross, fromNet } from "../kdv";
import { convertMinor } from "../money";
import {
  confirmRecurringSchema,
  recordTransactionSchema,
  reverseTransactionSchema,
  voidTransactionSchema,
  type ConfirmRecurringInput,
  type RecordTransactionInput,
  type ReverseTransactionInput,
  type VoidTransactionInput,
} from "../schemas";
import type { FinTransaction, FxSource } from "../types";
import {
  dbFail,
  fail,
  insertStamp,
  updateStamp,
  type Actor,
  type FinDb,
  type WriteOptions,
  type WriteResult,
} from "./common";
import { getOrFetchRate } from "./fx";
import { todayInIstanbul } from "@/lib/dates";

export type FxFields = {
  fx_rate: string | null;
  fx_rate_date: string | null;
  fx_source: FxSource;
  fx_override_reason: string | null;
  amount_try_minor: number | null;
};

/** Resolve the TRY side of an amount: identity, manual override (with reason), TCMB, or 'missing'. */
export async function resolveFx(
  db: FinDb,
  i: {
    date: string;
    currency: string;
    amountMinor: number;
    override?: string | null;
    reason?: string | null;
    persist: boolean;
  }
): Promise<{ ok: true; fx: FxFields; warnings: string[] } | { ok: false; error: string }> {
  if (i.currency === "TRY") {
    return {
      ok: true,
      warnings: [],
      fx: { fx_rate: "1", fx_rate_date: i.date, fx_source: "identity", fx_override_reason: null, amount_try_minor: i.amountMinor },
    };
  }
  if (i.override) {
    if (!i.reason) return { ok: false, error: "A manual FX rate needs fx_override_reason (e.g. the rate agreed in the contract)." };
    return {
      ok: true,
      warnings: [],
      fx: {
        fx_rate: i.override,
        fx_rate_date: i.date,
        fx_source: "manual",
        fx_override_reason: i.reason,
        amount_try_minor: convertMinor(i.amountMinor, i.override),
      },
    };
  }
  const r = await getOrFetchRate(db, i.date, i.currency, { persist: i.persist });
  if (!r) {
    return {
      ok: true,
      warnings: [`No TCMB rate available for ${i.currency}; the TRY amount is left empty (fx_source 'missing'). Add a manual rate or retry later.`],
      fx: { fx_rate: null, fx_rate_date: null, fx_source: "missing", fx_override_reason: null, amount_try_minor: null },
    };
  }
  const warnings =
    r.source === "tcmb_stale"
      ? [`TCMB is unreachable and no recent bulletin is cached: used the stale ${i.currency} rate from ${r.rateDate}.`]
      : [];
  return {
    ok: true,
    warnings,
    fx: {
      fx_rate: r.rate,
      fx_rate_date: r.rateDate,
      fx_source: r.source,
      fx_override_reason: null,
      amount_try_minor: convertMinor(i.amountMinor, r.rate),
    },
  };
}

export type TransactionPlan = { row: Record<string, unknown> };

/** Build the exact row recordTransaction would insert. Shared with invoice payments. */
export async function buildTransactionRow(
  db: FinDb,
  actor: Actor,
  raw: RecordTransactionInput,
  persist: boolean,
  forceDirection?: "in"
): Promise<{ ok: true; row: Record<string, unknown>; warnings: string[] } | { ok: false; error: string }> {
  const parsed = recordTransactionSchema.safeParse(forceDirection ? { ...raw, direction: forceDirection } : raw);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".") || "input"}: ${e.message}`).join("; "));
  const v = parsed.data;

  if (v.direction === "transfer") {
    if (!v.account_id || !v.counter_account_id) return fail("A transfer needs account_id and counter_account_id.");
    if (v.account_id === v.counter_account_id) return fail("A transfer needs two different accounts.");
    if (v.kdv_bp != null) return fail("A transfer cannot carry KDV.");
  } else if (v.counter_account_id) {
    return fail("counter_account_id is only for transfers.");
  }

  if (v.import_hash) {
    const { data: dup, error } = await db.from("fin_transactions").select("id").eq("import_hash", v.import_hash).limit(1);
    // Nothing in the database refuses a second copy, so an unanswered check stops the row.
    if (error) return dbFail("Could not check for a duplicate", error);
    if (dup && dup.length > 0) return fail("Duplicate import: a transaction with this import_hash already exists.");
  }

  // KDV: amount_minor is the document total (gross) unless amount_includes_kdv is false.
  let amountMinor = v.amount_minor;
  let kdv: { net_minor: number | null; kdv_bp: number | null; kdv_minor: number | null } = {
    net_minor: null,
    kdv_bp: null,
    kdv_minor: null,
  };
  if (v.kdv_bp != null) {
    const split = v.amount_includes_kdv ? fromGross(v.amount_minor, v.kdv_bp) : fromNet(v.amount_minor, v.kdv_bp);
    amountMinor = split.gross;
    kdv = { net_minor: split.net, kdv_bp: v.kdv_bp, kdv_minor: split.kdv };
  }

  const fx = await resolveFx(db, {
    date: v.occurred_on,
    currency: v.currency,
    amountMinor,
    override: v.fx_rate_override,
    reason: v.fx_override_reason,
    persist,
  });
  if (!fx.ok) return fail(fx.error);

  const row: Record<string, unknown> = {
    occurred_on: v.occurred_on,
    direction: v.direction,
    account_id: v.account_id ?? null,
    counter_account_id: v.direction === "transfer" ? v.counter_account_id ?? null : null,
    amount_minor: amountMinor,
    currency: v.currency,
    ...fx.fx,
    category_id: v.category_id ?? null,
    counterparty_id: v.counterparty_id ?? null,
    fin_project_id: v.fin_project_id ?? null,
    ...kdv,
    description: v.description ?? null,
    attachment_path: v.attachment_path ?? null,
    status: v.status,
    import_hash: v.import_hash ?? null,
    // Optional import columns: only sent when given, so rows without them
    // insert exactly as before.
    ...(v.receipt_number ? { receipt_number: v.receipt_number } : {}),
    ...(v.invoice_number ? { invoice_number: v.invoice_number } : {}),
    ...(v.payment_method ? { payment_method: v.payment_method } : {}),
    ...(v.notes ? { notes: v.notes } : {}),
    ...insertStamp(actor),
  };
  return { ok: true, row, warnings: fx.warnings };
}

/**
 * Record one ledger row. Preview (confirm=false) returns the exact row that
 * would be inserted and writes nothing (a preview may read TCMB but never
 * stores the rate).
 */
export async function recordTransaction(
  db: FinDb,
  actor: Actor,
  input: RecordTransactionInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const built = await buildTransactionRow(db, actor, input, confirm);
  if (!built.ok) return built;
  if (!confirm) return { ok: true, preview: true, plan: built.row, warnings: built.warnings };
  const { data, error } = await db.from("fin_transactions").insert(built.row).select().single();
  if (error || !data) return dbFail("Could not record the transaction", error);
  return { ok: true, preview: false, ids: [data.id as string], record: data as Record<string, unknown>, warnings: built.warnings };
}

async function loadTransaction(db: FinDb, id: string) {
  const { data, error } = await db.from("fin_transactions").select("*").eq("id", id).maybeSingle();
  if (error) return { ok: false, error: `Could not read the transaction: ${error.message}` } as const;
  if (!data) return { ok: false, error: "Transaction not found." } as const;
  return { ok: true, tx: data as FinTransaction } as const;
}

/** What a payment is counted towards: the invoices it covers and the client schedule payments tied to it. */
type PaymentUses = {
  allocations: { id: string; invoice_id: string; amount_minor: number }[];
  installments: { id: string }[];
};

async function loadPaymentUses(db: FinDb, txId: string): Promise<{ ok: true; uses: PaymentUses } | { ok: false; error: string }> {
  const [alloc, inst] = await Promise.all([
    db.from("fin_invoice_payments").select("id,invoice_id,amount_minor").eq("transaction_id", txId).eq("status", "active"),
    db.from("project_payment_installments").select("id").eq("fin_transaction_id", txId),
  ]);
  if (alloc.error) return dbFail("Could not read the invoices this payment covers", alloc.error);
  if (inst.error) return dbFail("Could not read the client schedule this payment covers", inst.error);
  return {
    ok: true,
    uses: {
      allocations: (alloc.data ?? []) as PaymentUses["allocations"],
      installments: (inst.data ?? []) as PaymentUses["installments"],
    },
  };
}

/**
 * Take a payment that is being reversed off everything it was counted towards.
 * Left alone, its invoice would stay "paid" and vanish from receivables. The
 * schedule row keeps its status and loses only the link, so Finance shows it as
 * "Not in books": whether the client still owes it is a person's call.
 * Safe to repeat: a second run finds only what the first did not reach.
 */
async function releasePaymentUses(db: FinDb, actor: Actor, uses: PaymentUses): Promise<{ ok: true } | { ok: false; error: string }> {
  for (const a of uses.allocations) {
    const { data: invoice, error: iErr } = await db.from("fin_invoices").select("*").eq("id", a.invoice_id).maybeSingle();
    if (iErr) return dbFail("Could not read an invoice this payment covers", iErr);
    const { data: others, error: oErr } = await db
      .from("fin_invoice_payments")
      .select("id,amount_minor")
      .eq("invoice_id", a.invoice_id)
      .eq("status", "active");
    if (oErr) return dbFail("Could not read an invoice's other payments", oErr);
    const stillPaid = ((others ?? []) as { id: string; amount_minor: number }[])
      .filter((o) => o.id !== a.id)
      .reduce((s, o) => s + o.amount_minor, 0);

    // The allocation goes last: until then a retry still finds it.
    const inv = invoice as { id: string; status: string; gross_minor: number } | null;
    if (inv && inv.status !== "void" && inv.status !== "draft" && stillPaid < inv.gross_minor) {
      const { error } = await db
        .from("fin_invoices")
        .update({ status: stillPaid > 0 ? "partially_paid" : "sent", ...updateStamp(actor) })
        .eq("id", inv.id);
      if (error) return dbFail("Could not reopen an invoice this payment covers", error);
      const { error: mErr } = await db
        .from("fin_milestones")
        .update({ status: "invoiced", ...updateStamp(actor) })
        .eq("invoice_id", inv.id)
        .eq("status", "paid");
      if (mErr) return dbFail("Could not reopen the milestones of an invoice this payment covers", mErr);
    }
    const { error } = await db.from("fin_invoice_payments").update({ status: "void", ...updateStamp(actor) }).eq("id", a.id);
    if (error) return dbFail("Could not take the payment off its invoice", error);
  }
  for (const i of uses.installments) {
    const { error } = await db.from("project_payment_installments").update({ fin_transaction_id: null }).eq("id", i.id);
    if (error) return dbFail("Could not untie the payment from the client schedule", error);
  }
  return { ok: true };
}

function releaseWarnings(uses: PaymentUses): string[] {
  const out: string[] = [];
  const n = uses.allocations.length;
  if (n > 0) out.push(`The payment comes off ${n} invoice${n === 1 ? "" : "s"}, which count${n === 1 ? "s" : ""} as unpaid again.`);
  if (uses.installments.length > 0) {
    out.push("It is also untied from the client's payment schedule, which still says paid there: change it on the project if the client owes it again.");
  }
  return out;
}

/** True when a posted reversal already cancels this row. */
export async function isReversed(db: FinDb, txId: string): Promise<{ ok: true; reversed: boolean } | { ok: false; error: string }> {
  const { data, error } = await db.from("fin_transactions").select("id").eq("reverses_id", txId).limit(1);
  if (error) return dbFail("Could not check for an existing reversal", error);
  return { ok: true, reversed: (data ?? []).length > 0 };
}

/**
 * Reversal = a NEW posted row with the opposite direction, same amounts,
 * reverses_id set (PLAN §5a). A client payment is first taken off the invoices
 * and schedule it was counted towards; if posting then fails, trying again works.
 */
export async function reverseTransaction(
  db: FinDb,
  actor: Actor,
  input: ReverseTransactionInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const parsed = reverseTransactionSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "));
  const v = parsed.data;

  const loaded = await loadTransaction(db, v.transaction_id);
  if (!loaded.ok) return fail(loaded.error);
  const tx = loaded.tx;
  if (tx.status === "void") return fail("This transaction is void; there is nothing to reverse.");
  if (tx.status === "pending") return fail("A pending transaction was never posted: void it instead of reversing it.");
  if (tx.reverses_id) return fail("This row is itself a reversal; a reversal cannot be reversed. Record a new transaction instead.");
  const prior = await isReversed(db, tx.id);
  if (!prior.ok) return prior;
  if (prior.reversed) return fail("This transaction has already been reversed.");
  const loadedUses = await loadPaymentUses(db, tx.id);
  if (!loadedUses.ok) return loadedUses;
  const warnings = releaseWarnings(loadedUses.uses);

  const direction = tx.direction === "in" ? "out" : tx.direction === "out" ? "in" : "transfer";
  const row: Record<string, unknown> = {
    occurred_on: v.occurred_on ?? todayInIstanbul(),
    direction,
    account_id: tx.direction === "transfer" ? tx.counter_account_id : tx.account_id,
    counter_account_id: tx.direction === "transfer" ? tx.account_id : null,
    amount_minor: tx.amount_minor,
    currency: tx.currency,
    fx_rate: tx.fx_rate,
    fx_rate_date: tx.fx_rate_date,
    fx_source: tx.fx_source,
    fx_override_reason: tx.fx_override_reason,
    amount_try_minor: tx.amount_try_minor,
    category_id: tx.category_id,
    counterparty_id: tx.counterparty_id,
    fin_project_id: tx.fin_project_id,
    net_minor: tx.net_minor,
    kdv_bp: tx.kdv_bp,
    kdv_minor: tx.kdv_minor,
    description: `Reversal: ${v.reason}${tx.description ? ` (of: ${tx.description})` : ""}`.slice(0, 1000),
    status: "posted",
    reverses_id: tx.id,
    ...insertStamp(actor),
  };
  if (!confirm) return { ok: true, preview: true, plan: row, warnings };
  const released = await releasePaymentUses(db, actor, loadedUses.uses);
  if (!released.ok) return fail(`The transaction was not reversed, try again. ${released.error}`);
  const { data, error } = await db.from("fin_transactions").insert(row).select().single();
  if (error || !data) return dbFail("Could not record the reversal", error);
  return { ok: true, preview: false, ids: [data.id as string], record: data as Record<string, unknown>, warnings };
}

/** Void a PENDING row (a mistake that never happened). Posted rows are reversed instead. */
export async function voidTransaction(
  db: FinDb,
  actor: Actor,
  input: VoidTransactionInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const parsed = voidTransactionSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "));
  const loaded = await loadTransaction(db, parsed.data.transaction_id);
  if (!loaded.ok) return fail(loaded.error);
  if (loaded.tx.status !== "pending") {
    return fail(
      loaded.tx.status === "void"
        ? "This transaction is already void."
        : "Only pending transactions can be voided. Reverse a posted one instead."
    );
  }
  const patch = { status: "void", ...updateStamp(actor) };
  if (!confirm) return { ok: true, preview: true, plan: { id: loaded.tx.id, ...patch } };
  const { data, error } = await db.from("fin_transactions").update(patch).eq("id", loaded.tx.id).select().single();
  if (error || !data) return dbFail("Could not void the transaction", error);
  return { ok: true, preview: false, ids: [loaded.tx.id], record: data as Record<string, unknown> };
}

/** pending -> posted, optionally changing the amount or the date (FX and KDV are recomputed). */
export async function confirmRecurringItem(
  db: FinDb,
  actor: Actor,
  input: ConfirmRecurringInput,
  { confirm }: WriteOptions
): Promise<WriteResult<Record<string, unknown>>> {
  const parsed = confirmRecurringSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "));
  const v = parsed.data;
  const loaded = await loadTransaction(db, v.transaction_id);
  if (!loaded.ok) return fail(loaded.error);
  const tx = loaded.tx;
  if (tx.status !== "pending") return fail(`Only pending items can be confirmed (this one is ${tx.status}).`);

  const occurredOn = v.occurred_on ?? tx.occurred_on;
  let amountMinor = v.amount_minor ?? tx.amount_minor;
  const patch: Record<string, unknown> = { occurred_on: occurredOn, status: "posted" };

  if (tx.kdv_bp != null) {
    const split = fromGross(amountMinor, tx.kdv_bp);
    amountMinor = split.gross;
    Object.assign(patch, { net_minor: split.net, kdv_minor: split.kdv });
  }
  patch.amount_minor = amountMinor;

  const warnings: string[] = [];
  if (tx.fx_source === "manual") {
    patch.amount_try_minor = tx.fx_rate ? convertMinor(amountMinor, tx.fx_rate) : tx.amount_try_minor;
  } else {
    const fx = await resolveFx(db, { date: occurredOn, currency: tx.currency, amountMinor, persist: confirm });
    if (!fx.ok) return fail(fx.error);
    Object.assign(patch, fx.fx);
    warnings.push(...fx.warnings);
  }
  Object.assign(patch, updateStamp(actor));

  if (!confirm) return { ok: true, preview: true, plan: { id: tx.id, ...patch }, warnings };
  const { data, error } = await db.from("fin_transactions").update(patch).eq("id", tx.id).select().single();
  if (error || !data) return dbFail("Could not confirm the item", error);
  return { ok: true, preview: false, ids: [tx.id], record: data as Record<string, unknown>, warnings };
}
