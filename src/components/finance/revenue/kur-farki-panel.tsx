import Link from "next/link";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Money } from "@/components/finance/shell";
import { formatDateTR } from "@/lib/fin/format";
import type { FinInvoice, FinInvoicePayment } from "@/lib/fin/types";

const rateText = (r: string | null) =>
  r ? Number(r).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 6 }) : "-";

/**
 * "Kur farkı to invoice": every active allocation whose exchange difference is
 * non-zero. A positive figure is a gain the accountant issues a difference
 * invoice for; a negative one is a loss (a credit note). Nothing is issued here.
 */
export function KurFarkiPanel({
  invoices,
  payments,
  names,
  limit,
  invoiceId,
}: {
  invoices: FinInvoice[];
  payments: FinInvoicePayment[];
  names: Record<string, string>;
  /** Cap the list (the index page shows the newest few). */
  limit?: number;
  /** Restrict to one invoice (its detail page). */
  invoiceId?: string;
}) {
  const byId = new Map(invoices.map((i) => [i.id, i]));
  const all = payments
    .filter((p) => p.status === "active" && p.kur_farki_try_minor && (!invoiceId || p.invoice_id === invoiceId))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const rows = limit ? all.slice(0, limit) : all;
  const net = all.reduce((s, p) => s + (p.kur_farki_try_minor ?? 0), 0);

  return (
    <Panel>
      <PanelHeader
        title="Kur farkı to invoice"
        summary="Exchange differences for your accountant to invoice. Nothing is issued automatically."
        action={all.length > 0 ? <Money minor={net} currency="TRY" signed tone="auto" className="text-sm font-semibold" /> : null}
      />
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-faint">No exchange differences yet.</p>
      ) : (
        <ul>
          {rows.map((p) => {
            const inv = byId.get(p.invoice_id);
            return (
              <li
                key={p.id}
                className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 border-b border-line px-4 py-3 last:border-b-0"
              >
                <div className="min-w-0">
                  {inv && !invoiceId ? (
                    <Link
                      href={`/finance/invoices/${inv.id}`}
                      className="font-medium tabular-nums text-ink underline-offset-2 hover:underline"
                    >
                      {inv.internal_number}
                    </Link>
                  ) : (
                    <span className="font-medium text-ink">Allocation</span>
                  )}
                  <span className="text-faint">
                    {inv?.counterparty_id && names[inv.counterparty_id] ? ` · ${names[inv.counterparty_id]}` : ""}
                  </span>
                  <p className="mt-0.5 text-[calc(12px*var(--text-scale,1))] text-faint tabular-nums">
                    {inv ? <Money minor={p.amount_minor} currency={inv.currency} /> : null} paid {formatDateTR(p.created_at.slice(0, 10))}
                    {" · "}
                    rate {rateText(p.invoice_fx_rate)} → {rateText(p.payment_fx_rate)}
                  </p>
                </div>
                <Money
                  minor={p.kur_farki_try_minor}
                  currency="TRY"
                  signed
                  tone="auto"
                  className="self-center text-sm font-medium"
                />
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
