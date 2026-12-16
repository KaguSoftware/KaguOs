/**
 * Receivables aging and DSO. Pure. PLAN §5a: receivables = invoices with
 * status in {sent, partially_paid, overdue}, outstanding = gross - active
 * allocations, TRY value at the invoice's own fx_rate. Overdue = due_date <
 * today and outstanding > 0, whatever the stored status says.
 */
import { convertMinor, roundDiv } from "./money";
import { daysBetween, addDays } from "./readutil";
import type { FinInvoice, FinInvoicePayment } from "./types";

export type AgingBucket = "current" | "d1_30" | "d31_60" | "d61_90" | "d90_plus";
export const AGING_BUCKETS: AgingBucket[] = ["current", "d1_30", "d31_60", "d61_90", "d90_plus"];

export type OpenInvoice = {
  id: string;
  internalNumber: string;
  counterpartyId: string | null;
  clientName: string | null;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  outstandingMinor: number;
  outstandingTryMinor: number;
};

export type AgingClient = {
  counterpartyId: string | null;
  name: string | null;
  totalTryMinor: number;
  buckets: Record<AgingBucket, number>;
  invoices: { id: string; internalNumber: string; dueDate: string | null; bucket: AgingBucket; outstandingTryMinor: number }[];
};

export type AgingReport = {
  buckets: Record<AgingBucket, number>;
  totalTryMinor: number;
  byClient: AgingClient[];
};

/** current = not yet due (due today counts as not yet overdue) or no due date. */
export function agingBucket(dueDate: string | null, today: string): AgingBucket {
  if (!dueDate) return "current";
  const late = daysBetween(dueDate, today);
  if (late <= 0) return "current";
  if (late <= 30) return "d1_30";
  if (late <= 60) return "d31_60";
  if (late <= 90) return "d61_90";
  return "d90_plus";
}

export function emptyBuckets(): Record<AgingBucket, number> {
  return { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
}

/** TRY value of `minor` (in the invoice currency) at the invoice's own rate. */
export function invoiceTry(
  inv: FinInvoice,
  minor: number,
  latestRates: Record<string, string> = {},
): number {
  if (inv.currency === "TRY") return minor;
  if (inv.fx_rate) return convertMinor(minor, inv.fx_rate);
  if (inv.gross_try_minor != null && inv.gross_minor !== 0) {
    return Number(roundDiv(BigInt(minor) * BigInt(inv.gross_try_minor), BigInt(inv.gross_minor)));
  }
  const r = latestRates[inv.currency];
  return r ? convertMinor(minor, r) : 0;
}

/** Outstanding (gross - active allocations) per invoice, only those still owed. */
export function openInvoices(
  invoices: FinInvoice[],
  payments: FinInvoicePayment[],
  latestRates: Record<string, string> = {},
  clientNames: Record<string, string> = {},
): OpenInvoice[] {
  const paid = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== "active") continue;
    paid.set(p.invoice_id, (paid.get(p.invoice_id) ?? 0) + p.amount_minor);
  }
  const out: OpenInvoice[] = [];
  for (const inv of invoices) {
    if (inv.status !== "sent" && inv.status !== "partially_paid" && inv.status !== "overdue") continue;
    const outstanding = inv.gross_minor - (paid.get(inv.id) ?? 0);
    if (outstanding <= 0) continue;
    out.push({
      id: inv.id,
      internalNumber: inv.internal_number,
      counterpartyId: inv.counterparty_id,
      clientName: inv.counterparty_id ? (clientNames[inv.counterparty_id] ?? null) : null,
      issueDate: inv.issue_date,
      dueDate: inv.due_date,
      currency: inv.currency,
      outstandingMinor: outstanding,
      outstandingTryMinor: invoiceTry(inv, outstanding, latestRates),
    });
  }
  return out;
}

export function buildAging(invoices: OpenInvoice[], today: string): AgingReport {
  const buckets = emptyBuckets();
  const clients = new Map<string, AgingClient>();
  let total = 0;
  for (const inv of invoices) {
    if (inv.outstandingMinor <= 0) continue;
    const bucket = agingBucket(inv.dueDate, today);
    buckets[bucket] += inv.outstandingTryMinor;
    total += inv.outstandingTryMinor;
    const key = inv.counterpartyId ?? "none";
    let c = clients.get(key);
    if (!c) {
      c = { counterpartyId: inv.counterpartyId, name: inv.clientName, totalTryMinor: 0, buckets: emptyBuckets(), invoices: [] };
      clients.set(key, c);
    }
    if (!c.name && inv.clientName) c.name = inv.clientName;
    c.totalTryMinor += inv.outstandingTryMinor;
    c.buckets[bucket] += inv.outstandingTryMinor;
    c.invoices.push({
      id: inv.id,
      internalNumber: inv.internalNumber,
      dueDate: inv.dueDate,
      bucket,
      outstandingTryMinor: inv.outstandingTryMinor,
    });
  }
  const byClient = [...clients.values()].sort((a, b) => b.totalTryMinor - a.totalTryMinor);
  for (const c of byClient) c.invoices.sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  return { buckets, totalTryMinor: total, byClient };
}

/** Days sales outstanding = receivables / credit sales x days, 1 decimal. null without sales. */
export function dso(i: { receivablesTryMinor: number; creditSalesTryMinor: number; days: number }): number | null {
  if (i.creditSalesTryMinor <= 0) return null;
  return Math.round((i.receivablesTryMinor / i.creditSalesTryMinor) * i.days * 10) / 10;
}

/**
 * Credit sales: TRY gross of invoices (not draft / void) issued in the last
 * `days` days, i.e. issue_date in (today - days, today].
 */
export function creditSalesTry(
  invoices: FinInvoice[],
  today: string,
  days = 90,
  latestRates: Record<string, string> = {},
): number {
  const from = addDays(today, -days);
  let sum = 0;
  for (const inv of invoices) {
    if (inv.status === "draft" || inv.status === "void") continue;
    if (inv.issue_date <= from || inv.issue_date > today) continue;
    sum += invoiceTry(inv, inv.gross_minor, latestRates);
  }
  return sum;
}
