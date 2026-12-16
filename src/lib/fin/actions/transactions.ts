"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/actions/account";
import { recordTransactionSchema, type RecordTransactionInput } from "@/lib/fin/schemas";
import {
  recordTransaction,
  reverseTransaction,
  voidTransaction,
} from "@/lib/fin/service";
import { firstIssue, guard, intField, opt, refresh, text } from "./shared";

/*
 * Ledger writes go through the shared write service (same code as the MCP
 * tools) with the user's RLS client, source 'ui'. Descriptive fields of a
 * posted row are plain RLS updates (the DB guard allows exactly these).
 */

function inputFromForm(fd: FormData): RecordTransactionInput {
  return {
    occurred_on: text(fd, "occurred_on"),
    direction: text(fd, "direction") as "in" | "out" | "transfer",
    account_id: opt(fd, "account_id"),
    counter_account_id: opt(fd, "counter_account_id"),
    amount_minor: Number(text(fd, "amount_minor")),
    currency: text(fd, "currency") || "TRY",
    fx_rate_override: opt(fd, "fx_rate_override"),
    fx_override_reason: opt(fd, "fx_override_reason"),
    category_id: opt(fd, "category_id"),
    counterparty_id: opt(fd, "counterparty_id"),
    fin_project_id: opt(fd, "fin_project_id"),
    kdv_bp: intField(fd, "kdv_bp"),
    amount_includes_kdv: fd.get("amount_includes_kdv") === "on" || fd.get("amount_includes_kdv") === "true",
    description: opt(fd, "description"),
    status: text(fd, "status") === "pending" ? "pending" : "posted",
  };
}

function checkRaw(input: RecordTransactionInput): string | null {
  if (!Number.isSafeInteger(input.amount_minor) || input.amount_minor <= 0) return "Enter an amount above zero.";
  if (input.fx_rate_override && !input.fx_override_reason) {
    return "A manual rate needs a reason (e.g. the rate agreed in the contract).";
  }
  return null;
}

export async function createTransaction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const input = inputFromForm(formData);
  const bad = checkRaw(input);
  if (bad) return { ok: false, message: bad };
  const parsed = recordTransactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const res = await recordTransaction(ctx.supabase, { userId: ctx.userId, source: "ui" }, parsed.data, {
    confirm: true,
  });
  if (!res.ok) return { ok: false, message: res.error };
  refresh();
  const warn = res.warnings?.[0];
  return {
    ok: true,
    message: warn ? `Recorded. ${warn}` : "Transaction recorded.",
    id: res.preview ? undefined : res.ids[0],
  };
}

export type FxPreview =
  | {
      ok: true;
      amountTryMinor: number | null;
      fxRate: string | null;
      fxRateDate: string | null;
      fxSource: string | null;
      warnings: string[];
    }
  | { ok: false; error: string };

/** Dry run through the service (confirm:false): what the TRY side and rate would be. */
export async function previewTransaction(input: {
  occurred_on: string;
  currency: string;
  amount_minor: number;
  fx_rate_override?: string;
  fx_override_reason?: string;
}): Promise<FxPreview> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return { ok: false, error: stop?.message ?? "Not allowed." };
  if (!Number.isSafeInteger(input.amount_minor) || input.amount_minor <= 0) {
    return { ok: false, error: "Enter an amount." };
  }
  const res = await recordTransaction(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    {
      occurred_on: input.occurred_on,
      direction: "out",
      amount_minor: input.amount_minor,
      currency: input.currency,
      fx_rate_override: input.fx_rate_override || undefined,
      fx_override_reason: input.fx_override_reason || undefined,
    },
    { confirm: false }
  );
  if (!res.ok) return { ok: false, error: res.error };
  if (!res.preview) return { ok: false, error: "Unexpected result." };
  const row = res.plan as Record<string, unknown>;
  return {
    ok: true,
    amountTryMinor: (row.amount_try_minor as number | null) ?? null,
    fxRate: (row.fx_rate as string | null) ?? null,
    fxRateDate: (row.fx_rate_date as string | null) ?? null,
    fxSource: (row.fx_source as string | null) ?? null,
    warnings: res.warnings ?? [],
  };
}

const idSchema = z.string().uuid();

export async function reverseTransactionAction(input: {
  transactionId: string;
  reason: string;
  occurredOn?: string;
}): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  if (!idSchema.safeParse(input.transactionId).success) return { ok: false, message: "Unknown transaction." };
  if (!input.reason.trim()) return { ok: false, message: "Give a reason for the reversal." };
  const res = await reverseTransaction(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    {
      transaction_id: input.transactionId,
      reason: input.reason.trim(),
      occurred_on: input.occurredOn || undefined,
    },
    { confirm: true }
  );
  if (!res.ok) return { ok: false, message: res.error };
  refresh();
  return { ok: true, message: "Reversed. A new entry offsets the original.", id: res.preview ? undefined : res.ids[0] };
}

export async function voidTransactionAction(transactionId: string): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  if (!idSchema.safeParse(transactionId).success) return { ok: false, message: "Unknown transaction." };
  const res = await voidTransaction(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    { transaction_id: transactionId },
    { confirm: true }
  );
  if (!res.ok) return { ok: false, message: res.error };
  refresh();
  return { ok: true, message: "Voided." };
}

const detailsSchema = z.object({
  id: z.string().uuid(),
  description: z.string().trim().max(1000).nullable(),
  category_id: z.string().uuid().nullable(),
  counterparty_id: z.string().uuid().nullable(),
  fin_project_id: z.string().uuid().nullable(),
});

/** Descriptive fields only — the DB guard refuses anything else on a posted row. */
export async function updateTransactionDetails(input: {
  id: string;
  description: string;
  category_id: string;
  counterparty_id: string;
  fin_project_id: string;
}): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const parsed = detailsSchema.safeParse({
    id: input.id,
    description: input.description.trim() || null,
    category_id: input.category_id || null,
    counterparty_id: input.counterparty_id || null,
    fin_project_id: input.fin_project_id || null,
  });
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const { id, ...patch } = parsed.data;
  const { error } = await ctx.supabase
    .from("fin_transactions")
    .update({ ...patch, updated_by: ctx.userId, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: `Could not save: ${error.message}` };
  refresh();
  return { ok: true, message: "Saved." };
}

/** Browser uploaded the file to the private `finance` bucket; this records where. */
export async function setTransactionAttachment(id: string, path: string | null): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Unknown transaction." };
  if (path !== null && (path.length > 500 || path.includes(".."))) return { ok: false, message: "Bad file path." };
  const { error } = await ctx.supabase
    .from("fin_transactions")
    .update({ attachment_path: path, updated_by: ctx.userId, source: "ui" })
    .eq("id", id);
  if (error) return { ok: false, message: `Could not save the attachment: ${error.message}` };
  refresh();
  return { ok: true, message: path ? "Attachment saved." : "Attachment removed." };
}

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------

/** Which of these import hashes already exist in the ledger. */
export async function findExistingImportHashes(hashes: string[]): Promise<string[]> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return [];
  const unique = [...new Set(hashes)].filter((h) => /^[0-9a-f]{16}$/.test(h));
  const found: string[] = [];
  for (let i = 0; i < unique.length; i += 200) {
    const { data } = await ctx.supabase
      .from("fin_transactions")
      .select("import_hash")
      .in("import_hash", unique.slice(i, i + 200));
    for (const r of data ?? []) if (r.import_hash) found.push(r.import_hash as string);
  }
  return found;
}

export type ImportRow = {
  date: string;
  /** Signed minor units: + money in, − money out. */
  amountMinor: number;
  description: string;
  hash: string;
};

export type ImportResult =
  | { ok: true; imported: number; skipped: number; failed: { index: number; error: string }[] }
  | { ok: false; message: string };

const importRowSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amountMinor: z.number().int().refine((n) => n !== 0 && Number.isSafeInteger(n)),
  description: z.string().max(1000),
  hash: z.string().regex(/^[0-9a-f]{16}$/),
});

export async function importTransactions(input: {
  accountId: string;
  currency: string;
  categoryId?: string;
  rows: ImportRow[];
}): Promise<ImportResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return { ok: false, message: stop?.message ?? "Not allowed." };
  if (!idSchema.safeParse(input.accountId).success) return { ok: false, message: "Choose an account first." };
  if (input.rows.length === 0) return { ok: false, message: "Nothing to import." };
  if (input.rows.length > 500) return { ok: false, message: "Import at most 500 rows at a time." };
  const rows = z.array(importRowSchema).safeParse(input.rows);
  if (!rows.success) return { ok: false, message: "Some rows could not be read. Re-check the mapping." };

  const failed: { index: number; error: string }[] = [];
  let imported = 0;
  let skipped = 0;
  // Sequential on purpose: each write may hit TCMB for a rate, and a duplicate
  // hash inside one batch must be seen by the next row's duplicate check.
  for (let i = 0; i < rows.data.length; i++) {
    const r = rows.data[i];
    const res = await recordTransaction(
      ctx.supabase,
      { userId: ctx.userId, source: "import" },
      {
        occurred_on: r.date,
        direction: r.amountMinor > 0 ? "in" : "out",
        account_id: input.accountId,
        amount_minor: Math.abs(r.amountMinor),
        currency: input.currency,
        category_id: input.categoryId || undefined,
        description: r.description || undefined,
        status: "posted",
        import_hash: r.hash,
      },
      { confirm: true }
    );
    if (res.ok) imported++;
    else if (res.error.startsWith("Duplicate import")) skipped++;
    else failed.push({ index: i, error: res.error });
  }
  refresh();
  return { ok: true, imported, skipped, failed };
}
