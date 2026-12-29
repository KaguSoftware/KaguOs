import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/fin/access";
import { allRowsOrThrow, rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { CreatePage } from "@/components/ui/create";
import { PayInvoiceForm } from "@/components/finance/revenue/pay-invoice-form";
import { loadAccounts } from "@/lib/fin/read/revenue";
import type { FinInvoice, FinTransaction } from "@/lib/fin/types";
import { todayInIstanbul } from "@/lib/dates";

export const metadata: Metadata = { title: "Record payment" };

export default async function PayInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFinance();

  const { data } = await selectOrThrow(
    ctx.supabase.from("fin_invoices").select("*").eq("id", id).maybeSingle(),
    "fin_invoices"
  );
  if (!data) notFound();
  const inv = data as FinInvoice;
  if (inv.status === "void" || inv.status === "draft") notFound();

  const [accounts, allocations, receiptRows] = await Promise.all([
    loadAccounts(ctx.supabase),
    allRowsOrThrow(
      (from, to) =>
        ctx.supabase
          .from("fin_invoice_payments")
          .select("invoice_id, transaction_id, amount_minor", { count: "exact" })
          .eq("status", "active")
          .order("id")
          .range(from, to),
      "fin_invoice_payments"
    ) as Promise<{ invoice_id: string; transaction_id: string; amount_minor: number }[]>,
    rowsOrThrow(
      ctx.supabase
        .from("fin_transactions")
        .select("id, occurred_on, description, amount_minor, counterparty_id")
        .eq("status", "posted")
        .eq("direction", "in")
        .is("reverses_id", null)
        .eq("currency", inv.currency)
        .order("occurred_on", { ascending: false })
        .limit(200),
      "fin_transactions (receipts)"
    ) as Promise<Pick<FinTransaction, "id" | "occurred_on" | "description" | "amount_minor" | "counterparty_id">[]>,
  ]);

  const used = new Map<string, number>();
  for (const a of allocations) used.set(a.transaction_id, (used.get(a.transaction_id) ?? 0) + a.amount_minor);
  const paidHere = allocations.filter((a) => a.invoice_id === id).reduce((s, a) => s + a.amount_minor, 0);

  const receipts = receiptRows
    .map((t) => ({
      id: t.id,
      occurred_on: t.occurred_on,
      description: t.description,
      remainingMinor: t.amount_minor - (used.get(t.id) ?? 0),
      mine: t.counterparty_id === inv.counterparty_id,
    }))
    .filter((t) => t.remainingMinor > 0)
    // This client's receipts first.
    .sort((a, b) => Number(b.mine) - Number(a.mine));

  return (
    <CreatePage
      title="Record payment"
      hint="Allocate money you received to this invoice. The kur farkı is worked out for you."
    >
      <PayInvoiceForm
        invoice={{
          id: inv.id,
          label: inv.internal_number,
          currency: inv.currency,
          outstandingMinor: Math.max(0, inv.gross_minor - paidHere),
          counterpartyId: inv.counterparty_id,
          projectId: inv.fin_project_id,
          kdvBp: inv.kdv_bp,
        }}
        accounts={accounts.map((a) => ({
          id: a.id,
          name: a.name,
          currency: a.currency,
          archived_at: a.archived_at,
        }))}
        receipts={receipts.map(({ id: rid, occurred_on, description, remainingMinor }) => ({
          id: rid,
          occurred_on,
          description,
          remainingMinor,
        }))}
        today={todayInIstanbul()}
      />
    </CreatePage>
  );
}
