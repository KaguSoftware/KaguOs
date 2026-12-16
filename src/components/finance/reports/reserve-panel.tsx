"use client";

import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ConfirmButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useAction } from "@/lib/use-action";
import { usePendingPush } from "@/components/shell/route-progress";
import { Money } from "@/components/finance/shell";
import { formatDateTR } from "@/lib/fin/format";
import { reverseReserveEntryAction } from "@/lib/fin/actions/reserve";
import type { FinTaxReserveEntry } from "@/lib/fin/types";

const KIND: Record<string, string> = {
  auto_income: "From income",
  auto_reversal: "Income reversed",
  release: "Tax payment",
  manual: "Manual adjustment",
};

export function ReservePanel({
  balanceMinor,
  entries,
  reservePercent,
}: {
  balanceMinor: number;
  entries: FinTaxReserveEntry[];
  reservePercent: string;
}) {
  const push = usePendingPush();
  const { run } = useAction();
  const reversed = new Set(entries.filter((e) => e.reverses_id).map((e) => e.reverses_id));
  return (
    <div id="reserve">
      <div className="flex flex-wrap items-end justify-between gap-3 px-4 pb-3 pt-4">
        <div>
          <p className="text-xs text-muted">Reserve balance</p>
          <p className="text-2xl font-semibold tracking-tight"><Money minor={balanceMinor} currency="TRY" /></p>
          <p className="mt-1 max-w-md text-xs text-faint">
            An estimate, not tax advice. {reservePercent} of every payment received is set aside
            automatically. Record a tax payment when you pay, so the reserve comes back down.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="primary" size="sm" onClick={() => push("/finance/reports/reserve/new?kind=release")}>
            <Plus className="size-3.5" aria-hidden /> Record tax payment
          </Button>
          <Button size="sm" onClick={() => push("/finance/reports/reserve/new?kind=manual")}>Adjust</Button>
        </div>
      </div>
      {entries.length === 0 ? (
        <EmptyState icon={Plus} title="No reserve movements yet" hint="They appear as income is received." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <caption className="sr-only">Tax reserve movements, newest first</caption>
            <thead>
              <tr className="border-b border-line text-xs text-faint">
                <th scope="col" className="px-4 py-2 text-left font-medium">Date</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">Movement</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Amount</th>
                <th scope="col" className="w-24 px-4 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {entries.slice(0, 200).map((e) => {
                const canReverse = (e.kind === "release" || e.kind === "manual") && e.status === "posted" && !e.reverses_id && !reversed.has(e.id);
                return (
                  <tr key={e.id} className="border-b border-line/60 last:border-0 align-top">
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums text-muted">{formatDateTR(e.entry_date)}</td>
                    <td className="px-3 py-2">
                      <span className="text-ink">{KIND[e.kind] ?? e.kind}</span>
                      {e.status === "void" && <Badge tone="faint" className="ml-1.5">Void</Badge>}
                      {reversed.has(e.id) && <Badge tone="faint" className="ml-1.5">Reversed</Badge>}
                      {e.note && <p className="max-w-sm truncate text-xs text-faint">{e.note}</p>}
                    </td>
                    <td className="px-3 py-2 text-right"><Money minor={e.amount_minor} currency="TRY" signed tone="auto" /></td>
                    <td className="px-4 py-2 text-right">
                      {canReverse && (
                        <ConfirmButton
                          variant="ghost"
                          size="sm"
                          confirmLabel="Sure?"
                          sheetTitle="Reverse this entry?"
                          sheetMessage="A new entry that cancels it is added."
                          sheetConfirmLabel="Reverse"
                          onConfirm={() => run(() => reverseReserveEntryAction(e.id), { success: "Entry reversed." })}
                        >
                          Reverse
                        </ConfirmButton>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
