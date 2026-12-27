"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateForm, CreateOverlay } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { AmountInput, CurrencyDropdown, Money, StatusChip } from "@/components/finance/shell";
import { useAction } from "@/lib/use-action";
import { saveMilestone, setMilestoneStatus } from "@/lib/fin/actions/milestones";
import { formatDateTR } from "@/lib/fin/format";
import type { FinMilestone, MilestoneStatus } from "@/lib/fin/types";

const STATUS_OPTIONS = [
  { value: "planned", label: "Planned" },
  { value: "invoiced", label: "Invoiced" },
  { value: "paid", label: "Paid" },
];
const TONE = { planned: "faint", invoiced: "info", paid: "green" } as const;

export function MilestonesSection({
  projectId,
  projectCurrency,
  currencies,
  milestones,
}: {
  projectId: string;
  projectCurrency: string | null;
  currencies: string[];
  milestones: FinMilestone[];
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  // null = closed, "new" = add, a milestone = edit it.
  const [editing, setEditing] = useState<FinMilestone | "new" | null>(null);
  // Optimistic status, keyed by id; cleared once the server value lands via refresh.
  const [optimistic, setOptimistic] = useState<Record<string, MilestoneStatus>>({});
  const [seen, setSeen] = useState(milestones);
  if (seen !== milestones) {
    setSeen(milestones);
    setOptimistic({});
  }

  const current = editing && editing !== "new" ? editing : null;

  function changeStatus(m: FinMilestone, status: MilestoneStatus) {
    run(() => setMilestoneStatus(m.id, status), {
      optimistic: () => setOptimistic((o) => ({ ...o, [m.id]: status })),
      rollback: () =>
        setOptimistic((o) => {
          const { [m.id]: _drop, ...rest } = o;
          void _drop;
          return rest;
        }),
      onSuccess: () => router.refresh(),
    });
  }

  return (
    <Panel>
      <PanelHeader
        title="Milestones"
        summary={milestones.length ? `${milestones.length} total` : undefined}
        action={
          <Button type="button" size="sm" onClick={() => setEditing("new")}>
            <Plus className="size-3.5" aria-hidden />
            Add milestone
          </Button>
        }
      />
      {milestones.length === 0 ? (
        <p className="px-4 py-6 text-sm text-faint">No milestones yet. Add the stages you bill in.</p>
      ) : (
        <ul>
          {milestones.map((m) => {
            const status = optimistic[m.id] ?? m.status;
            return (
              <li
                key={m.id}
                className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-[1fr_auto_9rem_auto]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{m.name}</p>
                  <p className="text-[calc(12px*var(--text-scale,1))] tabular-nums text-faint">
                    {m.due_date ? `Due ${formatDateTR(m.due_date)}` : "No due date"}
                  </p>
                </div>
                <div className="text-right text-sm">
                  {m.amount_minor != null && m.currency ? (
                    <Money minor={m.amount_minor} currency={m.currency} />
                  ) : (
                    <span className="text-faint">-</span>
                  )}
                </div>
                <div className="max-sm:order-last">
                  {m.invoice_id ? (
                    <StatusChip tone={TONE[status]}>{STATUS_OPTIONS.find((o) => o.value === status)?.label}</StatusChip>
                  ) : (
                    <Dropdown
                      value={status}
                      onChange={(v) => changeStatus(m, v as MilestoneStatus)}
                      options={STATUS_OPTIONS}
                      searchThreshold={0}
                      disabled={pending}
                    />
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit ${m.name}`}
                  onClick={() => setEditing(m)}
                >
                  <Pencil className="size-3.5" aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <CreateOverlay
          title={current ? "Edit milestone" : "New milestone"}
          hint="Milestones are never deleted. Set one back to planned if it falls through."
          open
          onClose={() => setEditing(null)}
        >
          <CreateForm
            action={saveMilestone}
            fieldLabels={current ? {} : { name: "Name", amount: "Amount", due_date: "Due date" }}
            submitLabel={current ? "Save milestone" : "Add milestone"}
            onCancel={() => setEditing(null)}
            onDone={() => {
              setEditing(null);
              router.refresh();
            }}
          >
            <input type="hidden" name="fin_project_id" value={projectId} />
            {current && <input type="hidden" name="id" value={current.id} />}
            <Field label="Name" htmlFor="ms-name">
              <Input id="ms-name" name="name" maxLength={200} defaultValue={current?.name ?? ""} placeholder="e.g. Design approved" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Amount" htmlFor="ms-amount" hint="Before KDV.">
                <AmountInput id="ms-amount" name="amount" defaultMinor={current?.amount_minor ?? null} />
              </Field>
              <Field label="Currency" htmlFor="ms-currency">
                <CurrencyDropdown
                  id="ms-currency"
                  name="currency"
                  currencies={currencies}
                  defaultValue={current?.currency ?? projectCurrency ?? currencies[0] ?? "TRY"}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Due date" htmlFor="ms-due">
                <DatePicker id="ms-due" name="due_date" defaultValue={current?.due_date ?? ""} placeholder="No due date" />
              </Field>
              <Field label="Status" htmlFor="ms-status">
                <Dropdown
                  id="ms-status"
                  name="status"
                  defaultValue={current?.status ?? "planned"}
                  options={STATUS_OPTIONS}
                  searchThreshold={0}
                />
              </Field>
            </div>
          </CreateForm>
        </CreateOverlay>
      )}
    </Panel>
  );
}
