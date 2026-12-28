"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/data/session";
import type { ActionResult } from "@/lib/actions/account";
import { blockIfNotFinance } from "@/lib/fin/access";
import { recordInvoiceSchema, recordInvoicePaymentSchema } from "@/lib/fin/schemas";
import { recordInvoice, recordInvoicePayment } from "@/lib/fin/service";
import {
  firstIssue,
  intOr,
  minorOrNull,
  opt,
  text,
} from "@/components/finance/revenue/form-utils";

/*
 * Invoice writes. Creating an invoice and recording a payment go through the
 * shared write service (same code path as the MCP tools, so rate lookup, kur
 * farkı and milestone linking are identical). Official number, "mark sent" and
 * void are descriptive/status edits on a config-like row: plain RLS updates.
 */

const SECTION = "/finance";
const refresh = () => revalidatePath(SECTION, "layout");

async function guard() {
  const stop = await blockIfNotFinance();
  if (stop) return { stop: { ok: false, message: stop.error } as ActionResult, ctx: null };
  return { stop: null, ctx: await getSessionContext() };
}

function invoiceInput(fd: FormData) {
  return {
    internal_number: opt(fd, "internal_number"),
    official_number: opt(fd, "official_number"),
    counterparty_id: opt(fd, "counterparty_id"),
    fin_project_id: opt(fd, "fin_project_id"),
    issue_date: text(fd, "issue_date"),
    due_date: opt(fd, "due_date"),
    currency: text(fd, "currency") || "TRY",
    net_minor: minorOrNull(text(fd, "net")) ?? undefined,
    kdv_bp: intOr(text(fd, "kdv_bp"), 2000),
    fx_rate_override: opt(fd, "fx_rate_override"),
    fx_override_reason: opt(fd, "fx_override_reason"),
    status: text(fd, "status") === "sent" ? "sent" : "draft",
    notes: opt(fd, "notes"),
    milestone_ids: fd.getAll("milestone_ids").map(String).filter(Boolean),
  };
}

export async function createInvoice(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;

  const raw = invoiceInput(formData);
  if (!raw.issue_date) raw.issue_date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  if (raw.net_minor === undefined) return { ok: false, message: "Enter a net amount above zero." };
  if (raw.fx_rate_override && !raw.fx_override_reason) {
    return { ok: false, message: "A manual rate needs a reason (e.g. the rate agreed in the contract)." };
  }
  const parsed = recordInvoiceSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };

  const res = await recordInvoice(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    parsed.data,
    { confirm: true }
  );
  if (!res.ok) return { ok: false, message: res.error };
  refresh();
  return {
    ok: true,
    message: "Invoice created.",
    id: res.preview ? undefined : res.ids[0],
  };
}

export type InvoicePreview =
  | {
      ok: true;
      fx_rate: string | null;
      fx_rate_date: string | null;
      fx_source: string | null;
      gross_try_minor: number | null;
    }
  | { ok: false; error: string };

/** Dry run of recordInvoice (confirm:false): the TRY value and the rate it would use. */
export async function previewInvoice(input: {
  currency: string;
  net_minor: number;
  kdv_bp: number;
  issue_date: string;
  fx_rate_override?: string;
  fx_override_reason?: string;
}): Promise<InvoicePreview> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return { ok: false, error: stop?.message ?? "Not allowed." };

  const parsed = recordInvoiceSchema.safeParse({
    currency: input.currency,
    net_minor: input.net_minor,
    kdv_bp: input.kdv_bp,
    issue_date: input.issue_date,
    fx_rate_override: input.fx_rate_override || undefined,
    fx_override_reason: input.fx_rate_override ? input.fx_override_reason || "preview" : undefined,
    status: "draft",
  });
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const res = await recordInvoice(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    parsed.data,
    { confirm: false }
  );
  if (!res.ok) return { ok: false, error: res.error };

  // The plan's exact shape belongs to the service; read the fields defensively.
  const plan = (res as { plan?: unknown }).plan as Record<string, unknown> | undefined;
  const pool: Record<string, unknown>[] = [];
  if (plan) {
    pool.push(plan);
    for (const key of ["invoice", "row", "record"]) {
      const nested = plan[key];
      if (nested && typeof nested === "object") pool.push(nested as Record<string, unknown>);
    }
  }
  const pick = (k: string) => pool.map((p) => p[k]).find((v) => v !== undefined && v !== null);
  const num = pick("gross_try_minor");
  return {
    ok: true,
    fx_rate: pick("fx_rate") != null ? String(pick("fx_rate")) : null,
    fx_rate_date: pick("fx_rate_date") != null ? String(pick("fx_rate_date")) : null,
    fx_source: pick("fx_source") != null ? String(pick("fx_source")) : null,
    gross_try_minor: typeof num === "number" ? num : null,
  };
}

export async function setOfficialNumber(
  invoiceId: string,
  officialNumber: string
): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const value = officialNumber.trim().slice(0, 60);
  const { error } = await ctx.supabase
    .from("fin_invoices")
    .update({ official_number: value || null, source: "ui" })
    .eq("id", invoiceId);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true, message: value ? "Official number saved." : "Official number cleared." };
}

export async function markInvoiceSent(invoiceId: string): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const { error } = await ctx.supabase
    .from("fin_invoices")
    .update({ status: "sent", source: "ui" })
    .eq("id", invoiceId)
    .eq("status", "draft");
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true, message: "Marked as sent." };
}

export async function voidInvoice(invoiceId: string, reason: string): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const why = reason.trim().slice(0, 500);
  if (!why) return { ok: false, message: "Give a reason for voiding this invoice." };

  const { data: invoice, error: readError } = await ctx.supabase
    .from("fin_invoices")
    .select("id, status, notes")
    .eq("id", invoiceId)
    .maybeSingle();
  if (readError) return { ok: false, message: readError.message };
  if (!invoice) return { ok: false, message: "Invoice not found." };
  if (invoice.status === "void") return { ok: false, message: "Already void." };

  const { data: allocations, error: payError } = await ctx.supabase
    .from("fin_invoice_payments")
    .select("id")
    .eq("invoice_id", invoiceId)
    .eq("status", "active")
    .limit(1);
  if (payError) return { ok: false, message: payError.message };
  if (allocations && allocations.length > 0) {
    return {
      ok: false,
      message: "This invoice has payments allocated to it. Void or reverse those first.",
    };
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const notes = [invoice.notes, `Voided ${stamp}: ${why}`].filter(Boolean).join("\n");
  const { error } = await ctx.supabase
    .from("fin_invoices")
    .update({ status: "void", notes, source: "ui" })
    .eq("id", invoiceId);
  if (error) return { ok: false, message: error.message };

  // Free any milestones that were waiting on this invoice.
  const { error: milestoneError } = await ctx.supabase
    .from("fin_milestones")
    .update({ status: "planned", invoice_id: null, source: "ui" })
    .eq("invoice_id", invoiceId)
    .eq("status", "invoiced");

  refresh();
  if (milestoneError) {
    return {
      ok: false,
      message: `Invoice voided, but its milestones still say invoiced: ${milestoneError.message}`,
    };
  }
  return { ok: true, message: "Invoice voided." };
}

/** Record a payment against one invoice: allocate an existing receipt or create one. */
export async function recordPayment(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;

  const invoiceId = text(formData, "invoice_id");
  const mode = text(formData, "mode") === "existing" ? "existing" : "new";
  const amount = minorOrNull(text(formData, "amount"));
  if (!invoiceId) return { ok: false, message: "Missing invoice." };
  if (amount === null) return { ok: false, message: "Enter the amount to allocate (above zero)." };

  let input: unknown;
  if (mode === "existing") {
    const tx = text(formData, "transaction_id");
    if (!tx) return { ok: false, message: "Pick the receipt to allocate." };
    input = { transaction_id: tx, allocations: [{ invoice_id: invoiceId, amount_minor: amount }] };
  } else {
    const account = text(formData, "account_id");
    if (!account) return { ok: false, message: "Pick the account the money landed in." };
    input = {
      new_transaction: {
        occurred_on:
          text(formData, "occurred_on") ||
          new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date()),
        direction: "in",
        account_id: account,
        amount_minor: amount,
        currency: text(formData, "currency") || "TRY",
        counterparty_id: opt(formData, "counterparty_id"),
        fin_project_id: opt(formData, "fin_project_id"),
        kdv_bp: intOr(text(formData, "kdv_bp"), 0),
        amount_includes_kdv: true,
        description: opt(formData, "description") ?? `Payment for ${text(formData, "invoice_label")}`.trim(),
        status: "posted",
      },
      allocations: [{ invoice_id: invoiceId, amount_minor: amount }],
    };
  }

  const parsed = recordInvoicePaymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };

  const res = await recordInvoicePayment(
    ctx.supabase,
    { userId: ctx.userId, source: "ui" },
    parsed.data,
    { confirm: true }
  );
  if (!res.ok) return { ok: false, message: res.error };
  refresh();
  return { ok: true, message: "Payment recorded." };
}
