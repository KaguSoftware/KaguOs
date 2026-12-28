"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todayInIstanbul } from "@/lib/utils";
import { fail, type ActionResult } from "@/lib/action-result";
import type {
  ContractStatus,
  Currency,
  RecurringCadence,
  TransactionStatus,
  TransactionType,
} from "@/lib/types";
import { sectionWrite } from "@/lib/actions/guards";
import { oneOf, text, textOrNull } from "@/lib/form-data";

const CURRENCIES: Currency[] = ["TRY", "USD", "EUR"];
const TYPES: TransactionType[] = ["income", "expense"];
const TRANSACTION_STATUSES: TransactionStatus[] = ["pending", "paid"];
const CADENCES: RecurringCadence[] = ["monthly", "yearly"];
const CONTRACT_STATUSES: ContractStatus[] = ["draft", "active", "expired", "terminated"];

const BAD_AMOUNT = "Amount must be a positive number.";

/** Every write here changes the one finance page the section has. */
function refreshFinance() {
  revalidatePath("/management/finance");
}

function parseAmount(raw: string): number | null {
  if (!raw) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/**
 * The day of the month a recurring item bills on, or null for "same day it
 * started". Anything outside 1–31 falls back to null rather than erroring: the
 * form can only submit valid days, so a bad value means a hand-built request,
 * and inventing a schedule for it would be worse than leaving it unset.
 */
function parseBillingDay(raw: string): number | null {
  if (!raw) return null;
  const day = Number(raw);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
}

/** What the transaction form edits. Null when the amount isn't usable. */
function transactionFields(formData: FormData) {
  const amount = parseAmount(text(formData, "amount"));
  if (amount === null) return null;
  return {
    type: oneOf(formData.get("type"), TYPES, "expense"),
    amount,
    currency: oneOf(formData.get("currency"), CURRENCIES, "TRY"),
    status: oneOf(formData.get("status"), TRANSACTION_STATUSES, "paid"),
    occurred_on: text(formData, "occurred_on") || todayInIstanbul(),
    client: textOrNull(formData, "client"),
    project_id: textOrNull(formData, "project_id"),
    notes: textOrNull(formData, "notes"),
  };
}

/** What the recurring-item form edits. Null when the amount isn't usable. */
function recurringFields(formData: FormData) {
  const amount = parseAmount(text(formData, "amount"));
  if (amount === null) return null;
  return {
    type: oneOf(formData.get("type"), TYPES, "expense"),
    name: textOrNull(formData, "name", 160) ?? "Untitled item",
    counterparty: textOrNull(formData, "counterparty"),
    amount,
    currency: oneOf(formData.get("currency"), CURRENCIES, "TRY"),
    cadence: oneOf(formData.get("cadence"), CADENCES, "monthly"),
    billing_day: parseBillingDay(text(formData, "billing_day")),
    started_on: text(formData, "started_on") || todayInIstanbul(),
    notes: textOrNull(formData, "notes"),
  };
}

// ---------- FX rates ----------

export async function setFxRate(
  currency: "USD" | "EUR",
  rate: number
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;
  if (!["USD", "EUR"].includes(currency)) return fail("Invalid currency.");
  if (!Number.isFinite(rate) || rate <= 0) {
    return fail("Rate must be a positive number.");
  }

  const { error } = await ctx.supabase.from("fx_rates").upsert({
    currency,
    rate_to_try: rate,
    updated_by: ctx.userId,
  });
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: `1 ${currency} = ${rate} TL saved.` };
}

// ---------- Transactions ----------

export async function createTransaction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const fields = transactionFields(formData);
  if (!fields) return fail(BAD_AMOUNT);

  const { error } = await ctx.supabase
    .from("transactions")
    .insert({ ...fields, created_by: ctx.userId });
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: "Transaction recorded." };
}

export async function updateTransaction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;
  const id = text(formData, "id");
  if (!id) return fail("Missing transaction id.");

  const fields = transactionFields(formData);
  if (!fields) return fail(BAD_AMOUNT);

  const { error } = await ctx.supabase.from("transactions").update(fields).eq("id", id);
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: "Transaction saved." };
}

/**
 * The one-click settle. Same shape as setRecurringCanceled: the row's own
 * button flips the fact, no form. `paid: false` re-opens a transaction marked
 * paid by mistake.
 */
export async function setTransactionPaid(
  transactionId: string,
  paid: boolean
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("transactions")
    .update({ status: paid ? "paid" : "pending" })
    .eq("id", transactionId);
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: paid ? "Marked paid." : "Marked pending." };
}

export async function updateRecurring(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;
  const id = text(formData, "id");
  if (!id) return fail("Missing item id.");

  const fields = recurringFields(formData);
  if (!fields) return fail(BAD_AMOUNT);

  const { error } = await ctx.supabase.from("recurring_items").update(fields).eq("id", id);
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: "Recurring item saved." };
}

export async function deleteTransaction(transactionId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("transactions")
    .delete()
    .eq("id", transactionId);
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: "Transaction deleted." };
}

// ---------- Recurring items ----------

export async function createRecurring(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const fields = recurringFields(formData);
  if (!fields) return fail(BAD_AMOUNT);

  const { error } = await ctx.supabase
    .from("recurring_items")
    .insert({ ...fields, created_by: ctx.userId });
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: "Recurring item added." };
}

export async function setRecurringCanceled(
  itemId: string,
  canceled: boolean
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("recurring_items")
    .update({ canceled_on: canceled ? todayInIstanbul() : null })
    .eq("id", itemId);
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: canceled ? "Marked canceled." : "Reactivated." };
}

export async function deleteRecurring(itemId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("recurring_items")
    .delete()
    .eq("id", itemId);
  if (error) return fail(error);

  refreshFinance();
  return { ok: true, message: "Recurring item deleted." };
}

// ---------- Contracts ----------

function contractFields(formData: FormData) {
  return {
    title: text(formData, "title").slice(0, 200) || "Untitled contract",
    client: text(formData, "client").slice(0, 160) || "Unknown client",
    starts_on: textOrNull(formData, "starts_on"),
    ends_on: textOrNull(formData, "ends_on"),
    status: oneOf(formData.get("status"), CONTRACT_STATUSES, "draft"),
    notes: textOrNull(formData, "notes"),
  };
}

export async function createContract(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const { data: contract, error } = await ctx.supabase
    .from("contracts")
    .insert({ ...contractFields(formData), created_by: ctx.userId })
    .select("id")
    .single();
  if (error || !contract) return fail(error?.message ?? "Failed.");

  revalidatePath("/management/finance");
  revalidatePath("/finance/contracts");
  redirect(`/finance/contracts/${contract.id}`);
}

export async function updateContract(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;
  const id = text(formData, "id");
  if (!id) return fail("Missing contract id.");

  const { error } = await ctx.supabase
    .from("contracts")
    .update(contractFields(formData))
    .eq("id", id);
  if (error) return fail(error);

  revalidatePath("/management/finance");
  revalidatePath("/finance/contracts");
  revalidatePath(`/finance/contracts/${id}`);
  return { ok: true, message: "Contract saved." };
}

/** Called after the browser uploads straight to the private `contracts` bucket. */
export async function attachContractFile(
  contractId: string,
  filePath: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const { data: existing, error: readError } = await ctx.supabase
    .from("contracts")
    .select("file_path")
    .eq("id", contractId)
    .maybeSingle();
  if (readError) return fail(readError);

  const { data: updated, error } = await ctx.supabase
    .from("contracts")
    .update({ file_path: filePath })
    .eq("id", contractId)
    .select("id");
  if (error) return fail(error);
  if (!updated?.length) return fail("This contract no longer exists.");

  let message = "File attached.";
  if (existing?.file_path && existing.file_path !== filePath) {
    const { error: removeError } = await ctx.supabase.storage.from("contracts").remove([existing.file_path]);
    if (removeError) message = `File attached, but the old file could not be deleted from storage: ${removeError.message}`;
  }

  revalidatePath(`/finance/contracts/${contractId}`);
  return { ok: true, message };
}

export async function removeContractFile(contractId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const { data: contract, error: readError } = await ctx.supabase
    .from("contracts")
    .select("file_path")
    .eq("id", contractId)
    .maybeSingle();
  if (readError) return fail(readError);
  if (!contract?.file_path) return fail("No file attached.");

  // The file goes first: if that fails the row still points at it and Remove can be retried.
  const { error: removeError } = await ctx.supabase.storage.from("contracts").remove([contract.file_path]);
  if (removeError) return fail(`The file could not be deleted: ${removeError.message}`);

  const { error } = await ctx.supabase
    .from("contracts")
    .update({ file_path: null })
    .eq("id", contractId);
  if (error) return fail(error);

  revalidatePath(`/finance/contracts/${contractId}`);
  return { ok: true, message: "File removed." };
}

export async function deleteContract(contractId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("management");
  if (stop) return stop;

  const { data: contract, error: readError } = await ctx.supabase
    .from("contracts")
    .select("file_path")
    .eq("id", contractId)
    .maybeSingle();
  if (readError) return fail(readError);

  // The file goes first: if that fails the contract is still there and Delete can be retried.
  if (contract?.file_path) {
    const { error: removeError } = await ctx.supabase.storage.from("contracts").remove([contract.file_path]);
    if (removeError) {
      return fail(`Not deleted. The attached file could not be removed: ${removeError.message}`);
    }
  }

  const { error } = await ctx.supabase
    .from("contracts")
    .delete()
    .eq("id", contractId);
  if (error) return fail(error);

  revalidatePath("/management/finance");
  revalidatePath("/finance/contracts");
  redirect("/finance/contracts");
}
