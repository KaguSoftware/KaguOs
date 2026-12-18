"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { CreateForm } from "@/components/ui/create";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Dropdown } from "@/components/ui/dropdown";
import { Input, Textarea } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { DatePicker } from "@/components/ui/date-picker";
import { usePendingPush } from "@/components/shell/route-progress";
import { AmountInput, CounterpartyDropdown, CurrencyDropdown, Money } from "@/components/finance/shell";
import type { CounterpartyOption } from "@/components/finance/shell";
import { createDealAction, updateDealAction } from "@/lib/fin/actions/deals";
import type { FinDeal } from "@/lib/fin/types";

const OPEN_STAGES = [
  { value: "lead", label: "Lead", hint: "First contact" },
  { value: "proposal", label: "Proposal", hint: "Quote sent" },
  { value: "negotiation", label: "Negotiation", hint: "Terms in discussion" },
];

type Row = { key: number; date: string; amountMinor: number | null };

/**
 * Create (/pipeline/new) and edit (/pipeline/[id]) share one form. The stage
 * is picked here only when creating, from the open stages; after that it moves
 * on the board, where won/lost ask for confirmation because they have effects.
 */
export function DealForm({
  counterparties,
  currencies,
  deal,
}: {
  counterparties: CounterpartyOption[];
  currencies: string[];
  deal?: FinDeal;
}) {
  const router = useRouter();
  const push = usePendingPush();
  const [currency, setCurrency] = useState(deal?.currency ?? currencies[0] ?? "TRY");
  const [amountMinor, setAmountMinor] = useState<number | null>(deal?.amount_minor ?? null);

  const [rows, setRows] = useState<Row[]>(() =>
    (deal?.payment_schedule ?? []).map((e, i) => ({
      key: i,
      date: e.date,
      amountMinor: e.amount_minor,
    }))
  );
  const [nextKey, setNextKey] = useState(deal?.payment_schedule?.length ?? 0);
  const addRow = () => {
    setRows((rs) => [...rs, { key: nextKey, date: "", amountMinor: null }]);
    setNextKey((k) => k + 1);
  };
  const patch = (key: number, next: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...next } : r)));

  const scheduled = rows.reduce((sum, r) => sum + (r.amountMinor ?? 0), 0);
  const scheduleJson = JSON.stringify(
    rows.map((r) => ({ date: r.date, amount_minor: r.amountMinor }))
  );

  return (
    <CreateForm
      action={deal ? updateDealAction : createDealAction}
      fieldLabels={{
        title: "Title",
        amount_minor: "Amount",
        expected_close_date: "Expected close date",
      }}
      submitLabel={deal ? "Save deal" : "Add deal"}
      onCancel={() => router.back()}
      onDone={() => push("/finance/pipeline")}
    >
      {deal && <input type="hidden" name="id" value={deal.id} />}
      <Field label="Title" htmlFor="deal-title">
        <Input
          id="deal-title"
          name="title"
          defaultValue={deal?.title ?? ""}
          placeholder="Website rebuild for Acme"
          autoFocus
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client" htmlFor="deal-client">
          <CounterpartyDropdown
            id="deal-client"
            name="counterparty_id"
            counterparties={counterparties.filter((c) => c.type !== "vendor")}
            defaultValue={deal?.counterparty_id ?? ""}
            noneLabel="No client yet"
          />
        </Field>
        {!deal && (
          <Field label="Or a new client" htmlFor="deal-client-new" hint="Used when no client is chosen.">
            <Input id="deal-client-new" name="counterparty_name" placeholder="Client name" />
          </Field>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Currency" htmlFor="deal-currency">
          <CurrencyDropdown
            id="deal-currency"
            name="currency"
            currencies={currencies}
            value={currency}
            onChange={setCurrency}
          />
        </Field>
        <Field label="Amount" htmlFor="deal-amount">
          <AmountInput
            id="deal-amount"
            name="amount_minor"
            currency={currency}
            defaultMinor={deal?.amount_minor ?? null}
            onMinorChange={setAmountMinor}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Probability" htmlFor="deal-probability" hint="Weights the deal in the forecast.">
          <NumberInput
            id="deal-probability"
            name="probability"
            decimals={0}
            suffix="%"
            defaultValue={deal?.probability ?? 50}
          />
        </Field>
        <Field label="Expected close date" htmlFor="deal-close">
          <DatePicker
            id="deal-close"
            name="expected_close_date"
            defaultValue={deal?.expected_close_date ?? ""}
          />
        </Field>
      </div>

      {deal ? (
        <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
          Stage: <span className="text-muted">{deal.stage}</span>. Move it on the board.
        </p>
      ) : (
        <Field label="Stage" htmlFor="deal-stage">
          <Dropdown id="deal-stage" name="stage" defaultValue="lead" options={OPEN_STAGES} searchThreshold={0} />
        </Field>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-[calc(13px*var(--text-scale,1))] font-medium text-muted">
          Payment schedule
        </legend>
        <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
          When the money is expected. Without a schedule, the whole amount counts on the close date.
          On a win, each row becomes a project milestone.
        </p>
        <input type="hidden" name="payment_schedule" value={scheduleJson} />
        {rows.map((row, index) => (
          <div key={row.key} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
            <DatePicker
              name={`schedule_date_${row.key}`}
              ariaLabel={`Payment ${index + 1} date`}
              defaultValue={row.date}
              onChange={(date) => patch(row.key, { date })}
            />
            <AmountInput
              name={`schedule_amount_${row.key}`}
              currency={currency}
              defaultMinor={row.amountMinor}
              onMinorChange={(m) => patch(row.key, { amountMinor: m })}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Remove payment ${index + 1}`}
              onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={addRow}>
            <Plus className="size-3.5" aria-hidden /> Add payment
          </Button>
          {rows.length > 0 && (
            <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
              Scheduled <Money minor={scheduled} currency={currency} className="text-muted" />
              {amountMinor !== null && scheduled !== amountMinor && (
                <>
                  {" "}
                  of <Money minor={amountMinor} currency={currency} className="text-muted" />
                </>
              )}
            </p>
          )}
        </div>
      </fieldset>

      <Field label="Notes" htmlFor="deal-notes">
        <Textarea id="deal-notes" name="notes" defaultValue={deal?.notes ?? ""} />
      </Field>
    </CreateForm>
  );
}

