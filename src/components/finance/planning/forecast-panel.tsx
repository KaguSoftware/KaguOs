import { Panel, PanelHeader } from "@/components/ui/panel";
import { Money } from "@/components/finance/shell";
import { ForecastChart } from "@/components/finance/overview/charts-lazy";
import type { ForecastMonth } from "@/lib/fin/forecast";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12" → "Dec 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-");
  return `${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

/**
 * Three months of cash, three scenarios. All TRY.
 *
 *  - Expected: invoices when due, deals by probability, recurring as scheduled.
 *  - Best: proposal and negotiation deals land in full.
 *  - Worst: deals do not land, invoices over 60 days late never arrive,
 *    and spending runs 10% over.
 *
 * A server component: the table is plain markup, only the chart is client code.
 */
export function ForecastPanel({
  forecast,
  startingCashMinor,
}: {
  forecast: ForecastMonth[];
  startingCashMinor: number;
}) {
  return (
    <Panel>
      <PanelHeader
        title="3-month cash forecast"
        summary={
          <>
            Starting from <Money minor={startingCashMinor} currency="TRY" /> available cash (after tax reserve and undeclared KDV)
          </>
        }
      />
      <ForecastChart
        data={forecast.map((m) => ({
          label: monthLabel(m.month),
          // The chart plots lira; the forecast is in kuruş.
          best: m.endCash.best / 100,
          expected: m.endCash.expected / 100,
          worst: m.endCash.worst / 100,
        }))}
      />
      <div className="overflow-x-auto px-4 pb-4">
        <table className="w-full min-w-[34rem] text-sm">
          <caption className="sr-only">
            Cash forecast by month: expected money in and out, and end-of-month cash in the worst,
            expected and best case.
          </caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-faint">
              <th scope="col" className="py-2 pr-3 font-medium">Month</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">In (expected)</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Out (expected)</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">End cash: worst</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Expected</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Best</th>
            </tr>
          </thead>
          <tbody>
            {forecast.map((m) => (
              <tr key={m.month} className="border-b border-line/60 last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-medium text-ink">
                  {monthLabel(m.month)}
                </th>
                <td className="px-3 py-2 text-right"><Money minor={m.inMinor.expected} currency="TRY" tone="income" /></td>
                <td className="px-3 py-2 text-right"><Money minor={m.outMinor.expected} currency="TRY" tone="expense" /></td>
                <td className="px-3 py-2 text-right"><Money minor={m.endCash.worst} currency="TRY" tone={m.endCash.worst < 0 ? "expense" : "plain"} /></td>
                <td className="px-3 py-2 text-right font-medium"><Money minor={m.endCash.expected} currency="TRY" tone={m.endCash.expected < 0 ? "expense" : "plain"} /></td>
                <td className="py-2 pl-3 text-right"><Money minor={m.endCash.best} currency="TRY" tone={m.endCash.best < 0 ? "expense" : "plain"} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[calc(13px*var(--text-scale,1))] text-faint">
          An estimate from what is known today, not a promise. Worst case drops all open deals and
          invoices more than 60 days late, and adds a 10% buffer to spending.
        </p>
      </div>
    </Panel>
  );
}
