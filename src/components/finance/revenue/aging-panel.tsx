import Link from "next/link";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Money } from "@/components/finance/shell";
import { AGING_BUCKETS, type AgingBucket, type AgingReport } from "@/lib/fin/aging";
import { formatDateTR } from "@/lib/fin/format";
import { cn } from "@/lib/utils";

const LABEL: Record<AgingBucket, string> = {
  current: "Current",
  d1_30: "1-30 days",
  d31_60: "31-60 days",
  d61_90: "61-90 days",
  d90_plus: "90+ days",
};

// Severity ramp as text/bar tints, from the neutral ink up to the danger token.
const TONE: Record<AgingBucket, string> = {
  current: "bg-primary/60",
  d1_30: "bg-amber/50",
  d31_60: "bg-amber/80",
  d61_90: "bg-danger/60",
  d90_plus: "bg-danger",
};

/** AR aging: five buckets in TRY (each invoice at its own rate) and per-client detail. */
export function AgingPanel({ aging }: { aging: AgingReport }) {
  const total = aging.totalTryMinor;
  return (
    <Panel>
      <PanelHeader
        title="Receivables aging"
        summary="Days past due, TRY at each invoice's own rate"
        action={<Money minor={total} currency="TRY" className="text-sm font-semibold" />}
      />
      <div className="px-4 pt-4">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-raised" aria-hidden>
          {AGING_BUCKETS.map((b) =>
            aging.buckets[b] > 0 && total > 0 ? (
              <div
                key={b}
                className={TONE[b]}
                style={{ width: `${(aging.buckets[b] / total) * 100}%` }}
              />
            ) : null
          )}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {AGING_BUCKETS.map((b) => (
            <div key={b} className="min-w-0">
              <dt className="flex items-center gap-1.5 text-[calc(12px*var(--text-scale,1))] text-faint">
                <span className={cn("size-2 shrink-0 rounded-full", TONE[b])} aria-hidden />
                {LABEL[b]}
              </dt>
              <dd className="mt-0.5 truncate text-sm font-medium tabular-nums text-ink">
                <Money minor={aging.buckets[b]} currency="TRY" />
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {aging.byClient.length === 0 ? (
        <p className="px-4 py-6 text-sm text-faint">Nothing is owed right now.</p>
      ) : (
        <div className="mt-4 overflow-x-auto border-t border-line">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-[calc(12px*var(--text-scale,1))] text-faint">
                <th className="px-4 py-2 font-medium">Client</th>
                {AGING_BUCKETS.map((b) => (
                  <th key={b} className="px-2 py-2 text-right font-medium">
                    {LABEL[b]}
                  </th>
                ))}
                <th className="px-4 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {aging.byClient.map((c) => (
                <tr key={c.counterpartyId ?? "none"} className="border-t border-line align-top">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-ink">{c.name ?? "No client"}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[calc(12px*var(--text-scale,1))] text-faint">
                      {c.invoices.map((inv) => (
                        <Link
                          key={inv.id}
                          href={`/finance/invoices/${inv.id}`}
                          className="tabular-nums underline-offset-2 hover:text-ink hover:underline"
                        >
                          {inv.internalNumber}
                          {inv.dueDate ? ` · due ${formatDateTR(inv.dueDate)}` : ""}
                        </Link>
                      ))}
                    </p>
                  </td>
                  {AGING_BUCKETS.map((b) => (
                    <td key={b} className="px-2 py-2.5 text-right tabular-nums text-muted">
                      {c.buckets[b] ? <Money minor={c.buckets[b]} currency="TRY" /> : <span className="text-faint">-</span>}
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                    <Money minor={c.totalTryMinor} currency="TRY" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
