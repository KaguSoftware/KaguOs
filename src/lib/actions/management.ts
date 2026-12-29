"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fail, type ActionResult } from "@/lib/action-result";
import type { ContractStatus } from "@/lib/types";
import { sectionWrite } from "@/lib/actions/guards";
import { oneOf, text, textOrNull } from "@/lib/form-data";

const CONTRACT_STATUSES: ContractStatus[] = ["draft", "active", "expired", "terminated"];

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

  revalidatePath("/marketing", "layout");
  return { ok: true, message: `1 ${currency} = ${rate} TL saved.` };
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

  revalidatePath("/finance/contracts");
  redirect("/finance/contracts");
}
