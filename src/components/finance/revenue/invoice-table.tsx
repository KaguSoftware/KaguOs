import { Money, InvoiceStatusChip } from "@/components/finance/shell";
import { formatDateTR } from "@/lib/fin/format";
import type { FinInvoice, InvoiceStatus } from "@/lib/fin/types";
import { RowLink } from "./ui";

export type InvoiceRow = {
  invoice: FinInvoice;
  status: InvoiceStatus;
  outstandingMinor: number;
  kurFarkiTryMinor: number;
  clientName: string | null;
};

const GRID = "md:grid md:grid-cols-[1.1fr_1.2fr_0.9fr_0.9fr_1fr_1fr_0.9fr_0.9fr] md:items-center md:gap-3";

/** Invoice list: a header + rows on desktop, two-line cards on a phone. */
export function InvoiceTable({ rows }: { rows: InvoiceRow[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div
        className={`${GRID} hidden border-b border-line px-4 py-2 text-[calc(12px*var(--text-scale,1))] font-medium text-faint`}
      >
        <span>Number</span>
        <span>Client</span>
        <span>Issued</span>
        <span>Due</span>
        <span className="text-right">Gross</span>
        <span className="text-right">Outstanding</span>
        <span className="text-right">Kur farkı</span>
        <span className="justify-self-end">Status</span>
      </div>
      {rows.map(({ invoice: inv, status, outstandingMinor, kurFarkiTryMinor, clientName }) => (
        <RowLink key={inv.id} href={`/finance/invoices/${inv.id}`} className={GRID}>
          <div className="min-w-0">
            <p className="truncate font-medium tabular-nums text-ink">{inv.internal_number}</p>
            {inv.official_number && (
              <p className="truncate text-[calc(12px*var(--text-scale,1))] tabular-nums text-faint">
                {inv.official_number}
              </p>
            )}
          </div>
          <p className="min-w-0 truncate text-sm text-muted max-md:mt-0.5">{clientName ?? "No client"}</p>
          <p className="text-sm tabular-nums text-muted max-md:hidden">{formatDateTR(inv.issue_date)}</p>
          <p className="text-sm tabular-nums text-muted max-md:hidden">
            {inv.due_date ? formatDateTR(inv.due_date) : "-"}
          </p>
          <p className="text-right text-sm max-md:hidden">
            <Money minor={inv.gross_minor} currency={inv.currency} />
          </p>
          <p className="text-right text-sm max-md:hidden">
            {status === "void" || status === "draft" ? (
              <span className="text-faint">-</span>
            ) : (
              <Money minor={outstandingMinor} currency={inv.currency} />
            )}
          </p>
          <p className="text-right text-sm max-md:hidden">
            {kurFarkiTryMinor ? <Money minor={kurFarkiTryMinor} currency="TRY" signed tone="auto" /> : <span className="text-faint">-</span>}
          </p>
          <div className="justify-self-end max-md:hidden">
            <InvoiceStatusChip status={status} />
          </div>
          {/* Phone: one compact line of the facts that matter. */}
          <div className="mt-1.5 flex items-center justify-between gap-3 md:hidden">
            <span className="text-sm text-muted">
              <Money minor={inv.gross_minor} currency={inv.currency} />
              {inv.due_date ? <span className="text-faint"> · due {formatDateTR(inv.due_date)}</span> : null}
            </span>
            <InvoiceStatusChip status={status} />
          </div>
        </RowLink>
      ))}
    </div>
  );
}
