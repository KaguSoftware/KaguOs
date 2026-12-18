"use client";

import { useRouter } from "next/navigation";
import { CreateForm } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { NumberInput } from "@/components/ui/number-input";
import { usePendingPush } from "@/components/shell/route-progress";
import { AmountInput, CounterpartyDropdown, CurrencyDropdown } from "@/components/finance/shell";
import { createProject, updateProject } from "@/lib/fin/actions/projects";
import type { FinProject } from "@/lib/fin/types";

const STATUS = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

const BILLING = [
  { value: "fixed", label: "Fixed price", hint: "One agreed amount" },
  { value: "milestone", label: "Milestones", hint: "Billed as stages complete" },
  { value: "retainer", label: "Retainer", hint: "Recurring monthly fee" },
  { value: "hourly", label: "Hourly", hint: "Billed by time" },
];

/** Create (no `project`) and edit (with one) share the same fields. */
export function ProjectForm({
  project,
  counterparties,
  kaguProjects,
  currencies,
}: {
  project?: FinProject;
  counterparties: { id: string; name: string; type?: "client" | "vendor" | "both"; archived_at?: string | null }[];
  kaguProjects: { id: string; name: string }[];
  currencies: string[];
}) {
  const router = useRouter();
  const push = usePendingPush();
  return (
    <CreateForm
      action={project ? updateProject : createProject}
      fieldLabels={
        project
          ? {}
          : { name: "Name", counterparty_id: "Client", contract_value: "Contract value", start_date: "Start date" }
      }
      submitLabel={project ? "Save project" : "Add project"}
      onCancel={() => router.back()}
      onDone={project ? undefined : () => push("/finance/projects")}
    >
      {project && <input type="hidden" name="id" value={project.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="fp-name">
          <Input id="fp-name" name="name" maxLength={200} defaultValue={project?.name ?? ""} placeholder="e.g. Acme website" />
        </Field>
        <Field label="KaguOS project" htmlFor="fp-link" hint="Link the work project, or leave it standalone.">
          <Dropdown
            id="fp-link"
            name="project_id"
            defaultValue={project?.project_id ?? ""}
            options={[{ value: "", label: "Standalone" }, ...kaguProjects.map((p) => ({ value: p.id, label: p.name }))]}
          />
        </Field>
      </div>
      <Field label="Client" htmlFor="fp-client">
        <CounterpartyDropdown
          id="fp-client"
          name="counterparty_id"
          counterparties={counterparties.filter((c) => c.type !== "vendor")}
          defaultValue={project?.counterparty_id ?? ""}
          noneLabel="No client"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Contract value" htmlFor="fp-value" hint="Before KDV.">
          <AmountInput
            id="fp-value"
            name="contract_value"
            defaultMinor={project?.contract_value_minor ?? null}
            currency={project?.currency ?? undefined}
          />
        </Field>
        <Field label="Currency" htmlFor="fp-currency">
          <CurrencyDropdown
            id="fp-currency"
            name="currency"
            currencies={currencies}
            defaultValue={project?.currency ?? currencies[0] ?? "TRY"}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start date" htmlFor="fp-start">
          <DatePicker id="fp-start" name="start_date" defaultValue={project?.start_date ?? ""} placeholder="No start date" />
        </Field>
        <Field label="End date" htmlFor="fp-end">
          <DatePicker id="fp-end" name="end_date" defaultValue={project?.end_date ?? ""} placeholder="No end date" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Status" htmlFor="fp-status">
          <Dropdown id="fp-status" name="status" defaultValue={project?.status ?? "active"} options={STATUS} searchThreshold={0} />
        </Field>
        <Field label="Billing model" htmlFor="fp-billing">
          <Dropdown
            id="fp-billing"
            name="billing_model"
            defaultValue={project?.billing_model ?? "fixed"}
            options={BILLING}
            searchThreshold={0}
          />
        </Field>
        <Field label="Hours" htmlFor="fp-hours" hint="Optional. Shows the effective hourly rate.">
          <NumberInput id="fp-hours" name="hours" decimals={2} suffix="h" defaultValue={project?.hours ?? ""} placeholder="0.00" />
        </Field>
      </div>
      <Field label="Notes" htmlFor="fp-notes">
        <Textarea id="fp-notes" name="notes" rows={3} maxLength={2000} defaultValue={project?.notes ?? ""} />
      </Field>
    </CreateForm>
  );
}
