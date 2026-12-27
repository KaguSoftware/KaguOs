"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { CreateForm } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { NumberInput } from "@/components/ui/number-input";
import { Button } from "@/components/ui/button";
import { usePendingPush } from "@/components/shell/route-progress";
import {
  AccountDropdown,
  AmountInput,
  CategoryDropdown,
  CounterpartyDropdown,
  CurrencyDropdown,
  ProjectDropdown,
  type AccountOption,
  type CategoryOption,
  type CounterpartyOption,
  type ProjectOption,
} from "@/components/finance/shell";
import { useAction } from "@/lib/use-action";
import {
  createRecurringRule,
  markRecurringVerified,
  setRecurringActive,
  updateRecurringRule,
} from "@/lib/fin/actions/recurring-rules";
import { formatBp } from "@/lib/fin/format";
import { anchorDayFor } from "@/lib/fin/recurring";
import type { FinRecurringRule } from "@/lib/fin/types";

const INTERVALS = [
  { value: "monthly", label: "Every month" },
  { value: "yearly", label: "Every year" },
  { value: "custom", label: "Every N months" },
];

const ANCHORS = [
  { value: "", label: "Same day as the next date" },
  ...Array.from({ length: 31 }, (_, i) => ({
    value: String(i + 1),
    label: `Day ${i + 1}`,
    hint: i + 1 > 28 ? "Shorter months charge on their last day" : undefined,
  })),
];

export function RecurringRuleForm({
  rule,
  accounts,
  categories,
  counterparties,
  projects,
  currencies,
  defaultKdvBp,
  today,
}: {
  rule?: FinRecurringRule;
  accounts: AccountOption[];
  categories: CategoryOption[];
  counterparties: CounterpartyOption[];
  projects: ProjectOption[];
  currencies: string[];
  defaultKdvBp: number;
  today: string;
}) {
  const router = useRouter();
  const push = usePendingPush();
  const [interval, setInterval] = useState<string>(rule?.interval ?? "monthly");
  const [direction, setDirection] = useState<string>(rule?.direction ?? "out");
  const [anchor, setAnchor] = useState(rule?.anchor_day ? String(rule.anchor_day) : "");
  const kdvOptions = [
    { value: "", label: "No KDV", hint: "No split is stored" },
    ...[...new Set([0, 100, 1000, 2000, defaultKdvBp, rule?.kdv_bp ?? 0])]
      .sort((a, b) => a - b)
      .map((bp) => ({ value: String(bp), label: formatBp(bp) })),
  ];

  return (
    <CreateForm
      action={rule ? updateRecurringRule : createRecurringRule}
      fieldLabels={rule ? {} : { description: "Description", amount: "Amount", next_date: "Next charge date", category_id: "Category" }}
      submitLabel={rule ? "Save rule" : "Add recurring rule"}
      onCancel={() => router.back()}
      onDone={rule ? undefined : () => push("/finance/expenses")}
    >
      {rule && <input type="hidden" name="id" value={rule.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Description" htmlFor="rr-desc">
          <Input id="rr-desc" name="description" maxLength={300} defaultValue={rule?.description ?? ""} placeholder="e.g. Vercel Pro" />
        </Field>
        <Field label="Direction" htmlFor="rr-dir">
          <Dropdown
            id="rr-dir"
            name="direction"
            value={direction}
            onChange={setDirection}
            searchThreshold={0}
            options={[
              { value: "out", label: "Money out", hint: "A subscription or cost we pay" },
              { value: "in", label: "Money in", hint: "A retainer we receive" },
            ]}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount per charge" htmlFor="rr-amount">
          <AmountInput id="rr-amount" name="amount" defaultMinor={rule?.amount_minor ?? null} />
        </Field>
        <Field label="Currency" htmlFor="rr-cur">
          <CurrencyDropdown id="rr-cur" name="currency" currencies={currencies} defaultValue={rule?.currency ?? currencies[0] ?? "TRY"} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Repeats" htmlFor="rr-int">
          <Dropdown id="rr-int" name="interval" value={interval} onChange={setInterval} options={INTERVALS} searchThreshold={0} />
        </Field>
        {/* Rendered always so the row doesn't reflow; only usable for "custom". */}
        <Field label="Months between charges" htmlFor="rr-months">
          <NumberInput
            id="rr-months"
            name="interval_months"
            decimals={0}
            defaultValue={rule?.interval === "custom" ? rule.interval_months : 2}
            className={interval === "custom" ? "" : "pointer-events-none opacity-40"}
          />
        </Field>
        <Field label="Charge day" htmlFor="rr-anchor">
          <Dropdown id="rr-anchor" name="anchor_day" value={anchor} onChange={setAnchor} options={ANCHORS} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Next charge date" htmlFor="rr-next">
          <DatePicker
            id="rr-next"
            name="next_date"
            defaultValue={rule?.next_date ?? today}
            onChange={(date) => {
              // Move the charge day along, or the charge after this one keeps the old day.
              if (date) setAnchor((a) => String(anchorDayFor(date, a ? Number(a) : null) ?? ""));
            }}
          />
        </Field>
        <Field label="Ends" htmlFor="rr-end" hint="Leave empty to run until you stop it.">
          <DatePicker id="rr-end" name="end_date" defaultValue={rule?.end_date ?? ""} placeholder="No end date" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="rr-cat">
          <CategoryDropdown
            id="rr-cat"
            name="category_id"
            categories={categories}
            kinds={direction === "in" ? ["income", "equity"] : ["expense", "equity"]}
            defaultValue={rule?.category_id ?? ""}
          />
        </Field>
        <Field label="Account" htmlFor="rr-acct">
          <AccountDropdown id="rr-acct" name="account_id" accounts={accounts} defaultValue={rule?.account_id ?? ""} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Counterparty" htmlFor="rr-cp">
          <CounterpartyDropdown id="rr-cp" name="counterparty_id" counterparties={counterparties} defaultValue={rule?.counterparty_id ?? ""} />
        </Field>
        <Field label="Project" htmlFor="rr-proj">
          <ProjectDropdown id="rr-proj" name="fin_project_id" projects={projects} defaultValue={rule?.fin_project_id ?? ""} />
        </Field>
        <Field label="KDV rate" htmlFor="rr-kdv" hint="Amount includes KDV.">
          <Dropdown
            id="rr-kdv"
            name="kdv_bp"
            defaultValue={rule ? String(rule.kdv_bp ?? "") : String(defaultKdvBp)}
            options={kdvOptions}
            searchThreshold={0}
          />
        </Field>
      </div>
      <Field label="Notes" htmlFor="rr-notes">
        <Textarea id="rr-notes" name="notes" rows={3} maxLength={1000} defaultValue={rule?.notes ?? ""} />
      </Field>
    </CreateForm>
  );
}

/** Verification flag and active toggle for an existing rule. */
export function RuleStatusBar({ rule }: { rule: FinRecurringRule }) {
  const router = useRouter();
  const { pending, run } = useAction();
  return (
    <div className="space-y-3">
      {rule.needs_verification && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-md border border-amber/30 bg-amber/10 px-4 py-3"
        >
          <AlertTriangle className="size-4 shrink-0 text-amber" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-amber">
            This amount hasn&apos;t been verified. Check it against the real charge, correct it below if needed, then mark it verified.
          </p>
          <Button
            type="button"
            size="sm"
            disabled={pending}
            onClick={() => run(() => markRecurringVerified(rule.id), { success: "Marked as verified.", onSuccess: () => router.refresh() })}
          >
            Mark verified
          </Button>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3 text-sm">
        <span className="text-muted">{rule.active ? "Active. New occurrences land in the inbox." : "Inactive. Nothing new is created. Reactivating starts from the next charge date, without the missed ones."}</span>
        <Button
          type="button"
          variant={rule.active ? "danger" : "outline"}
          size="sm"
          disabled={pending}
          onClick={() =>
            run(() => setRecurringActive(rule.id, !rule.active), {
              success: rule.active ? "Rule deactivated." : "Rule reactivated.",
              onSuccess: () => router.refresh(),
            })
          }
        >
          {rule.active ? "Deactivate" : "Reactivate"}
        </Button>
      </div>
    </div>
  );
}
