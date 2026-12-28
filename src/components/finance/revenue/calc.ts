import type { FinInvoice, FinInvoicePayment, InvoiceStatus } from "@/lib/fin/types";
import { convertMinor } from "@/lib/fin/money";

/** Today as YYYY-MM-DD in Istanbul, the company's calendar. */
export function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
}

/** Σ active allocations per invoice, in the invoice's currency. */
export function paidByInvoice(payments: FinInvoicePayment[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== "active") continue;
    out.set(p.invoice_id, (out.get(p.invoice_id) ?? 0) + p.amount_minor);
  }
  return out;
}

/** Σ active kur farkı (TRY minor, signed) per invoice. */
export function kurByInvoice(payments: FinInvoicePayment[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== "active" || !p.kur_farki_try_minor) continue;
    out.set(p.invoice_id, (out.get(p.invoice_id) ?? 0) + p.kur_farki_try_minor);
  }
  return out;
}

/**
 * The status a person should see. The stored status can be stale (nothing
 * flips `sent` to `overdue` overnight), so it is derived (PLAN §5a): overdue =
 * due_date < today with money still owed, whatever is stored.
 */
export function effectiveStatus(inv: FinInvoice, paidMinor: number, today: string): InvoiceStatus {
  if (inv.status === "void" || inv.status === "draft") return inv.status;
  const outstanding = inv.gross_minor - paidMinor;
  if (outstanding <= 0) return "paid";
  if (inv.due_date && inv.due_date < today) return "overdue";
  return paidMinor > 0 ? "partially_paid" : "sent";
}

/** An invoice-currency amount in TRY at the invoice's own rate (identity for TRY). */
export function tryAtInvoiceRate(minor: number, inv: FinInvoice): number | null {
  if (inv.currency === "TRY") return minor;
  if (!inv.fx_rate) return null;
  return convertMinor(minor, inv.fx_rate);
}

export const STATUS_LABEL: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  partially_paid: "Partly paid",
  paid: "Paid",
  overdue: "Overdue",
  void: "Void",
};

export const CURRENCY_OPTIONS = [
  { value: "TRY", label: "TRY · Turkish lira" },
  { value: "USD", label: "USD · US dollar" },
  { value: "EUR", label: "EUR · Euro" },
];
