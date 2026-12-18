"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dropdown } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { NumberInput } from "@/components/ui/number-input";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { useAction } from "@/lib/use-action";
import { CURRENCY_NAMES } from "@/components/finance/shell";
import { saveSettings } from "@/lib/fin/actions/settings";
import { parseMajor } from "@/lib/fin/money";
import type { ReminderSettings } from "@/lib/fin/types";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
].map((label, i) => ({ value: String(i + 1), label }));

const CURRENCY_CHOICES = ["TRY", "USD", "EUR", "GBP", "CHF"];

/** basis points → "25" / "12.5" for the percent field. */
const bpToPercent = (bp: number) => String(bp / 100);
/** "12.5" → 1250 through the money parser (percent has two decimals, like money). */
function percentToBp(text: string): number {
  try {
    return parseMajor(text || "0");
  } catch {
    return NaN;
  }
}

function ReminderRow({
  label,
  enabled,
  onEnabled,
  children,
}: {
  label: string;
  enabled: boolean;
  onEnabled: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
      <Checkbox label={label} checked={enabled} onChange={(e) => onEnabled(e.target.checked)} className="min-w-56" />
      {enabled && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function SettingsForm({
  initial,
}: {
  initial: {
    enabled_currencies: string[];
    default_kdv_bp: number;
    tax_reserve_bp: number;
    fiscal_year_start_month: number;
    kdv_declared_through: string | null;
    reminders: ReminderSettings;
  };
}) {
  const { pending, run } = useAction();
  const [currencies, setCurrencies] = useState(new Set(initial.enabled_currencies));
  const [kdv, setKdv] = useState(bpToPercent(initial.default_kdv_bp));
  const [reserve, setReserve] = useState(bpToPercent(initial.tax_reserve_bp));
  const [fyMonth, setFyMonth] = useState(String(initial.fiscal_year_start_month));
  const [declared, setDeclared] = useState(initial.kdv_declared_through ?? "");
  const [rem, setRem] = useState(initial.reminders);

  const dayOptions = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));
  const choices = [...new Set([...CURRENCY_CHOICES, ...initial.enabled_currencies])];

  function toggleCurrency(code: string, on: boolean) {
    setCurrencies((prev) => {
      const next = new Set(prev);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });
  }

  function save() {
    run(
      () =>
        saveSettings({
          enabled_currencies: [...currencies],
          default_kdv_bp: percentToBp(kdv),
          tax_reserve_bp: percentToBp(reserve),
          fiscal_year_start_month: Number(fyMonth),
          kdv_declared_through: declared || null,
          reminders: rem,
        }),
      { success: "Settings saved." }
    );
  }

  return (
    <div className="grid gap-6">
      <Panel>
        <PanelHeader title="Currencies" summary="TRY is always the reporting currency" />
        <div className="flex flex-wrap gap-x-6 gap-y-1 p-4">
          {choices.map((code) => (
            <Checkbox
              key={code}
              label={CURRENCY_NAMES[code] ? `${code} · ${CURRENCY_NAMES[code]}` : code}
              checked={currencies.has(code)}
              disabled={code === "TRY"}
              onChange={(e) => toggleCurrency(code, e.target.checked)}
            />
          ))}
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Tax" summary="Estimates for planning, not tax advice" />
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Default KDV rate" htmlFor="s-kdv" hint="Pre-selected on new invoices.">
            <NumberInput id="s-kdv" name="kdv" defaultValue={kdv} suffix="%" onValueChange={setKdv} />
          </Field>
          <Field label="Tax reserve" htmlFor="s-reserve" hint="Share of every incoming payment set aside.">
            <NumberInput id="s-reserve" name="reserve" defaultValue={reserve} suffix="%" onValueChange={setReserve} />
          </Field>
          <Field label="Fiscal year starts" htmlFor="s-fy">
            <Dropdown id="s-fy" options={MONTHS} value={fyMonth} onChange={setFyMonth} searchThreshold={0} />
          </Field>
          <Field
            label="KDV declared through"
            htmlFor="s-declared"
            hint="KDV collected after this date counts as not yet declared."
          >
            <DatePicker id="s-declared" name="declared" value={declared} onChange={setDeclared} />
          </Field>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Reminders" summary="Reminders only. Nothing is filed for you." />
        <div className="divide-y divide-line px-4 py-2">
          <ReminderRow
            label="Monthly KDV declaration"
            enabled={rem.kdv.enabled}
            onEnabled={(v) => setRem({ ...rem, kdv: { ...rem.kdv, enabled: v } })}
          >
            <span className="text-sm text-muted">Day</span>
            <Dropdown
              options={dayOptions}
              value={String(rem.kdv.day)}
              onChange={(v) => setRem({ ...rem, kdv: { ...rem.kdv, day: Number(v) } })}
              className="w-24"
              searchThreshold={0}
            />
          </ReminderRow>
          <ReminderRow
            label="Quarterly provisional tax (geçici vergi)"
            enabled={rem.gecici.enabled}
            onEnabled={(v) => setRem({ ...rem, gecici: { ...rem.gecici, enabled: v } })}
          >
            <span className="text-sm text-muted">Day</span>
            <Dropdown
              options={dayOptions}
              value={String(rem.gecici.day)}
              onChange={(v) => setRem({ ...rem, gecici: { ...rem.gecici, day: Number(v) } })}
              className="w-24"
              searchThreshold={0}
            />
          </ReminderRow>
          <ReminderRow
            label="Annual income tax"
            enabled={rem.income_tax.enabled}
            onEnabled={(v) => setRem({ ...rem, income_tax: { ...rem.income_tax, enabled: v } })}
          >
            <Dropdown
              options={MONTHS}
              value={String(rem.income_tax.month)}
              onChange={(v) => setRem({ ...rem, income_tax: { ...rem.income_tax, month: Number(v) } })}
              className="w-40"
              searchThreshold={0}
            />
            <Dropdown
              options={dayOptions}
              value={String(rem.income_tax.day)}
              onChange={(v) => setRem({ ...rem, income_tax: { ...rem.income_tax, day: Number(v) } })}
              className="w-24"
              searchThreshold={0}
            />
          </ReminderRow>
        </div>
      </Panel>

      <div>
        <Button variant="primary" onClick={save} disabled={pending}>
          {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
          Save settings
        </Button>
      </div>
    </div>
  );
}
