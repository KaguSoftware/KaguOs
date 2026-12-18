"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { CreateForm, CreateOverlay } from "@/components/ui/create";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { AccountDropdown, Money, StatusChip, type AccountOption } from "@/components/finance/shell";
import { useAction } from "@/lib/use-action";
import { linkInstallmentAction, recordInstallmentPaymentAction } from "@/lib/fin/actions/schedule";
import { formatDateTR, formatMoney } from "@/lib/fin/format";
import {
  installmentState,
  paidNotInBooks,
  scheduleTotals,
  toMinor,
  type ScheduleRow,
  type SchedulePlan,
  type ScheduleState,
} from "@/lib/fin/schedule";

const STATE_LABEL: Record<ScheduleState, string> = {
  paid: "Paid",
  waived: "Waived",
  overdue: "Overdue",
  due_soon: "Due soon",
  upcoming: "Upcoming",
};
const STATE_TONE = { paid: "green", waived: "faint", overdue: "danger", due_soon: "amber", upcoming: "faint" } as const;

export type LinkCandidate = { id: string; occurred_on: string; amount_minor: number; currency: string; description: string | null };

/**
 * The client's payment schedule, the same rows the client portal shows.
 * What was agreed, what came in, what is still owed and when.
 */
export function ClientScheduleSection({
  finProjectId,
  workProjectId,
  workProjectName,
  plans,
  rows,
  today,
  accounts,
  candidates,
}: {
  finProjectId: string;
  workProjectId: string | null;
  workProjectName: string | null;
  plans: SchedulePlan[];
  rows: ScheduleRow[];
  today: string;
  accounts: AccountOption[];
  candidates: LinkCandidate[];
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [recording, setRecording] = useState<ScheduleRow | null>(null);
  const [linking, setLinking] = useState<ScheduleRow | null>(null);
  const [linkTo, setLinkTo] = useState<string>("");

  if (!workProjectId) {
    return (
      <Panel>
        <PanelHeader title="Client schedule" />
        <p className="px-4 py-6 text-sm text-faint">
          Link this project to its Kagu OS project under Details to see the payment schedule the client sees in the portal.
        </p>
      </Panel>
    );
  }

  const totals = scheduleTotals(plans, rows, today);
  const planById = new Map(plans.map((p) => [p.id, p]));
  const visible = rows
    .filter((r) => planById.has(r.plan_id) && planById.get(r.plan_id)!.status !== "draft")
    .sort((a, b) => a.due_on.localeCompare(b.due_on) || a.seq - b.seq);
  const notInBooks = visible.filter(paidNotInBooks).length;

  return (
    <Panel>
      <PanelHeader
        title="Client schedule"
        summary={
          notInBooks > 0
            ? `${notInBooks} marked paid in the portal but not in the books`
            : "What the client agreed to pay, as the portal shows it"
        }
        action={
          <Link
            href={`/work/projects/${workProjectId}/client`}
            className="text-[calc(13px*var(--text-scale,1))] text-muted underline-offset-2 hover:text-ink hover:underline"
          >
            Edit schedule
          </Link>
        }
      />
      {visible.length === 0 ? (
        <p className="px-4 py-6 text-sm text-faint">
          {workProjectName ?? "This project"} has no payment schedule yet. Add one from Edit schedule.
        </p>
      ) : (
        <>
          <div className="grid gap-3 border-b border-line px-4 py-3 sm:grid-cols-2">
            {totals.map((t) => (
              <div key={t.currency} className="text-sm">
                <p className="text-muted">
                  Owed <span className="font-semibold text-ink"><Money minor={t.owedMinor} currency={t.currency} /></span> of{" "}
                  <Money minor={t.agreedMinor} currency={t.currency} />
                </p>
                <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
                  {t.overdueMinor > 0 ? `${formatMoney(t.overdueMinor, t.currency)} overdue` : "Nothing overdue"}
                  {t.nextDue ? ` · next ${formatMoney(t.nextDue.minor, t.currency)} on ${formatDateTR(t.nextDue.due_on)}` : ""}
                </p>
              </div>
            ))}
          </div>
          <ul>
            {visible.map((r) => {
              const plan = planById.get(r.plan_id)!;
              const state = installmentState(r, today);
              const missing = paidNotInBooks(r);
              return (
                <li
                  key={r.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 border-b border-line px-4 py-2.5 text-sm last:border-b-0 sm:grid-cols-[1fr_auto_7rem_auto]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{r.label || plan.title}</p>
                    <p className="text-[calc(12px*var(--text-scale,1))] tabular-nums text-faint">
                      {r.label ? `${plan.title} · ` : ""}
                      {state === "paid" && r.paid_on ? `Paid ${formatDateTR(r.paid_on)}` : `Due ${formatDateTR(r.due_on)}`}
                    </p>
                  </div>
                  <p className="text-right"><Money minor={toMinor(r.amount)} currency={plan.currency} /></p>
                  <div className="flex flex-wrap gap-1 max-sm:order-last">
                    <StatusChip tone={STATE_TONE[state]}>{STATE_LABEL[state]}</StatusChip>
                    {missing && <StatusChip tone="amber">Not in books</StatusChip>}
                  </div>
                  <div className="flex justify-end gap-1">
                    {!r.fin_transaction_id && state !== "waived" && (
                      <>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setRecording(r)} disabled={pending}>
                          {state === "paid" ? "Record" : "Record payment"}
                        </Button>
                        {candidates.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setLinkTo(candidates[0].id);
                              setLinking(r);
                            }}
                            disabled={pending}
                          >
                            Link
                          </Button>
                        )}
                      </>
                    )}
                    {r.fin_transaction_id && (
                      <Link
                        href={`/finance/transactions/${r.fin_transaction_id}`}
                        className="px-2 text-[calc(13px*var(--text-scale,1))] text-muted underline-offset-2 hover:text-ink hover:underline"
                      >
                        In books
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {recording && (
        <CreateOverlay
          title="Record this payment"
          hint={`Adds one income entry of ${formatMoney(toMinor(recording.amount), planById.get(recording.plan_id)!.currency)} tagged to this project, and marks the payment paid in the client portal.`}
          open
          onClose={() => setRecording(null)}
        >
          <CreateForm
            action={recordInstallmentPaymentAction}
            fieldLabels={{ occurred_on: "Received on" }}
            submitLabel="Record payment"
            onCancel={() => setRecording(null)}
            onDone={() => {
              setRecording(null);
              router.refresh();
            }}
          >
            <input type="hidden" name="installment_id" value={recording.id} />
            <input type="hidden" name="fin_project_id" value={finProjectId} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Received on" htmlFor="sched-date">
                <DatePicker id="sched-date" name="occurred_on" defaultValue={recording.paid_on ?? today} />
              </Field>
              <Field label="Into account" htmlFor="sched-account">
                <AccountDropdown id="sched-account" name="account_id" accounts={accounts} defaultValue="" />
              </Field>
            </div>
          </CreateForm>
        </CreateOverlay>
      )}

      {linking && (
        <CreateOverlay
          title="Link to a payment in the books"
          hint="For money that is already recorded, so it is not counted twice. The payment is marked paid in the client portal."
          open
          onClose={() => setLinking(null)}
        >
          <div className="space-y-4">
            <Field label="Payment in the books" htmlFor="sched-link">
              <Dropdown
                id="sched-link"
                value={linkTo}
                onChange={setLinkTo}
                options={candidates.map((c) => ({
                  value: c.id,
                  label: `${formatDateTR(c.occurred_on)} · ${formatMoney(c.amount_minor, c.currency)}`,
                  hint: c.description ?? undefined,
                }))}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setLinking(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!linkTo || pending}
                onClick={() =>
                  run(() => linkInstallmentAction(linking.id, finProjectId, linkTo), {
                    success: "Linked.",
                    onSuccess: () => {
                      setLinking(null);
                      router.refresh();
                    },
                  })
                }
              >
                Link payment
              </Button>
            </div>
          </div>
        </CreateOverlay>
      )}
    </Panel>
  );
}
