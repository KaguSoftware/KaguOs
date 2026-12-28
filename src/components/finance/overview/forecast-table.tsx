import { Money } from "@/components/finance/shell";
import type { ForecastMonth } from "@/lib/fin/forecast";

const T12 = "text-[calc(12px*var(--text-scale,1))]";
/** Supporting columns: there on a laptop, dropped on a phone so nothing scrolls sideways. */
// Also hidden from lg to xl, where this panel is half a narrow window and six
// columns ran off the page.
const WIDE = "max-sm:hidden lg:max-xl:hidden";

/**
 * Three months ahead. "Expected" end cash is the answer, so it leads (ink,
 * medium weight); worst and best are the range around it, quieter. Whole lira:
 * kuruş is noise in a forecast.
 */
export function ForecastTable({ rows, labels }: { rows: ForecastMonth[]; labels: string[] }) {
  return (
    <div className="overflow-x-auto border-t border-line">
      <table className={`w-full ${T12}`}>
        <thead>
          <tr className="text-faint">
            <th className="px-4 py-2 text-start font-medium">Month</th>
            <th className={`px-2 py-2 text-end font-medium ${WIDE}`}>In</th>
            <th className={`px-2 py-2 text-end font-medium ${WIDE}`}>Out</th>
            <th className="px-2 py-2 text-end font-medium text-muted">Expected cash</th>
            <th className="px-2 py-2 text-end font-medium">Worst</th>
            <th className={`px-4 py-2 text-end font-medium ${WIDE}`}>Best</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={r.month}>
              <td className="whitespace-nowrap px-4 py-2 text-muted">{labels[i]}</td>
              <td className={`whitespace-nowrap px-2 py-2 text-end text-muted ${WIDE}`}><Money minor={r.inMinor.expected} currency="TRY" whole /></td>
              <td className={`whitespace-nowrap px-2 py-2 text-end text-muted ${WIDE}`}><Money minor={r.outMinor.expected} currency="TRY" whole /></td>
              <td className="whitespace-nowrap px-2 py-2 text-end text-sm font-medium text-ink"><Money minor={r.endCash.expected} currency="TRY" whole /></td>
              <td className="whitespace-nowrap px-2 py-2 text-end text-muted"><Money minor={r.endCash.worst} currency="TRY" whole /></td>
              <td className={`whitespace-nowrap px-4 py-2 text-end text-muted ${WIDE}`}><Money minor={r.endCash.best} currency="TRY" whole /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}