import Link from "next/link";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Money, StatusChip } from "@/components/finance/shell";
import { formatDateTR, formatMoney } from "@/lib/fin/format";
import { openPayments, paidNotInBooks, scheduleTotals, type ScheduleRow, type SchedulePlan } from "@/lib/fin/schedule";

const STATE = {
  overdue: { label: "Overdue", tone: "danger" },
  due_soon: { label: "Due soon", tone: "amber" },
  upcoming: { label: "Upcoming", tone: "faint" },
} as const;

/**
 * What clients still owe, from the payment schedules the client portal shows.
 * One line per unpaid payment, soonest first, with totals per currency.
 */
export function ClientsOwePanel({
  plans,
  rows,
  today,
  projectName,
  clientOf,
  finProjectOf,
}: {
  plans: SchedulePlan[];
  rows: ScheduleRow[];
  today: string;
  /** Kagu OS project id -> name. */
  projectName: Map<string, string>;
  /** Kagu OS project id -> client name, from the Finance project linked to it. */
  clientOf: Map<string, string>;
  /** Kagu OS project id -> Finance project id. */
  finProjectOf: Map<string, string>;
}) {
  const open = openPayments(plans, rows, today);
  const totals = scheduleTotals(plans, rows, today);
  const live = new Set(plans.filter((p) => p.status === "active" || p.status === "completed").map((p) => p.id));
  const notInBooks = rows.filter((r) => live.has(r.plan_id) && paidNotInBooks(r)).length;

  return (
    <Panel>
        <PanelHeader
          title="What clients owe"
          summary={
            totals.length
              ? totals
                  .map((t) => `${formatMoney(t.owedMinor, t.currency)} owed${t.overdueMinor > 0 ? `, ${formatMoney(t.overdueMinor, t.currency)} overdue` : ""}`)
                  .join(" · ")
              : "From the payment schedules in the client portal"
          }
        />
        {open.length === 0 ? (
          <p className="px-4 py-6 text-sm text-faint">No unpaid scheduled payments.</p>
        ) : (
          <ul>
            {open.map(({ row, plan, minor, state }) => {
              const finId = finProjectOf.get(row.project_id);
              const name = projectName.get(row.project_id) ?? "Project";
              const client = clientOf.get(row.project_id);
              const s = STATE[state as keyof typeof STATE] ?? STATE.upcoming;
              return (
                <li
                  key={row.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 text-sm last:border-b-0 sm:grid-cols-[1fr_auto_7rem_6rem]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">
                      {finId ? (
                        <Link href={`/finance/projects/${finId}`} className="underline-offset-2 hover:underline">
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                    </p>
                    <p className="truncate text-[calc(12px*var(--text-scale,1))] text-faint">
                      {[client, plan.title, row.label].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <p className="text-right"><Money minor={minor} currency={plan.currency} /></p>
                  <p className="tabular-nums text-muted max-sm:order-last">Due {formatDateTR(row.due_on)}</p>
                  <div className="flex justify-end max-sm:order-last">
                    <StatusChip tone={s.tone}>{s.label}</StatusChip>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {notInBooks > 0 && (
          <p className="border-t border-line px-4 py-2 text-[calc(12px*var(--text-scale,1))] text-amber">
            {notInBooks} {notInBooks === 1 ? "payment is" : "payments are"} marked paid in the portal but not recorded in the books. Open the project to record or link {notInBooks === 1 ? "it" : "them"}.
          </p>
        )}
    </Panel>
  );
}
