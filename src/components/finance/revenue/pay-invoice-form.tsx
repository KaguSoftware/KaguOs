"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreateForm } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { Segmented } from "@/components/ui/segmented";
import { usePendingPush } from "@/components/shell/route-progress";
import { AccountDropdown, AmountInput, Money } from "@/components/finance/shell";
import { recordPayment } from "@/lib/fin/actions/invoices";
import { formatDateTR, formatMoney } from "@/lib/fin/format";

export type ReceiptOption = {
  id: string;
  occurred_on: string;
  description: string | null;
  remainingMinor: number;
};

export function PayInvoiceForm({
  invoice,
  accounts,
  receipts,
  today,
}: {
  invoice: {
    id: string;
    label: string;
    currency: string;
    outstandingMinor: number;
    counterpartyId: string | null;
    projectId: string | null;
    kdvBp: number;
  };
  accounts: { id: string; name: string; currency: string; archived_at: string | null }[];
  receipts: ReceiptOption[];
  today: string;
}) {
  const router = useRouter();
  const push = usePendingPush();
  const [mode, setMode] = useState<"new" | "existing">(receipts.length > 0 ? "existing" : "new");
  const [receipt, setReceipt] = useState("");
  const picked = receipts.find((r) => r.id === receipt);

  return (
    <CreateForm
      action={recordPayment}
      fieldLabels={{ amount: "Amount", ...(mode === "existing" ? { transaction_id: "Receipt" } : { account_id: "Account" }) }}
      submitLabel="Record payment"
      onCancel={() => router.back()}
      onDone={() => push(`/finance/invoices/${invoice.id}`)}
    >
      <input type="hidden" name="invoice_id" value={invoice.id} />
      <input type="hidden" name="invoice_label" value={invoice.label} />
      <input type="hidden" name="currency" value={invoice.currency} />
      <input type="hidden" name="counterparty_id" value={invoice.counterpartyId ?? ""} />
      <input type="hidden" name="fin_project_id" value={invoice.projectId ?? ""} />
      <input type="hidden" name="kdv_bp" value={invoice.kdvBp} />
      <input type="hidden" name="mode" value={mode} />

      <p className="rounded-md border border-line bg-surface px-4 py-3 text-sm text-muted">
        Outstanding on {invoice.label}:{" "}
        <Money minor={invoice.outstandingMinor} currency={invoice.currency} className="font-semibold text-ink" />
      </p>

      <Field label="Money received">
        <Segmented
          label="Where the money comes from"
          value={mode}
          onChange={setMode}
          options={[
            { key: "existing", label: "Existing receipt" },
            { key: "new", label: "New receipt" },
          ]}
        />
      </Field>

      {mode === "existing" ? (
        <Field
          label="Receipt"
          htmlFor="pay-receipt"
          hint={receipts.length === 0 ? `No unallocated ${invoice.currency} receipts. Record a new one.` : undefined}
        >
          <Dropdown
            id="pay-receipt"
            name="transaction_id"
            value={receipt}
            onChange={setReceipt}
            placeholder="Choose a receipt…"
            options={receipts.map((r) => ({
              value: r.id,
              label: `${formatDateTR(r.occurred_on)} · ${r.description || "Receipt"}`,
              hint: `${formatMoney(r.remainingMinor, invoice.currency)} unallocated`,
            }))}
          />
        </Field>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account" htmlFor="pay-account">
            <AccountDropdown
              id="pay-account"
              name="account_id"
              accounts={accounts}
              allowNone={false}
              defaultValue={accounts.find((a) => a.currency === invoice.currency && !a.archived_at)?.id ?? ""}
            />
          </Field>
          <Field label="Date received" htmlFor="pay-date" hint="Empty = today.">
            <DatePicker id="pay-date" name="occurred_on" defaultValue={today} />
          </Field>
        </div>
      )}

      <Field
        label="Amount to allocate"
        htmlFor="pay-amount"
        hint={
          mode === "existing" && picked
            ? `That receipt has ${formatMoney(picked.remainingMinor, invoice.currency)} left to allocate.`
            : "A partial amount leaves the rest outstanding."
        }
      >
        <AmountInput
          id="pay-amount"
          name="amount"
          currency={invoice.currency}
          defaultMinor={invoice.outstandingMinor}
        />
      </Field>

      {mode === "new" && (
        <Field label="Description" htmlFor="pay-desc">
          <Input id="pay-desc" name="description" maxLength={300} placeholder={`Payment for ${invoice.label}`} />
        </Field>
      )}
    </CreateForm>
  );
}
