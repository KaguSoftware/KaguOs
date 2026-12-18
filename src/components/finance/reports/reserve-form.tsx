"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreateForm } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Dropdown } from "@/components/ui/dropdown";
import { Textarea } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { usePendingPush } from "@/components/shell/route-progress";
import { AmountInput } from "@/components/finance/shell";
import { recordReserveEntryAction } from "@/lib/fin/actions/reserve";

export function ReserveForm({ initialKind }: { initialKind: "release" | "manual" }) {
  const router = useRouter();
  const push = usePendingPush();
  const [kind, setKind] = useState<string>(initialKind);
  return (
    <CreateForm
      action={recordReserveEntryAction}
      fieldLabels={{ amount_minor: "Amount", entry_date: "Date", note: "Note" }}
      submitLabel="Record"
      onCancel={() => router.back()}
      onDone={() => push("/finance/reports?tab=reserve")}
    >
      <Field label="Entry" htmlFor="rs-kind">
        <Dropdown
          id="rs-kind"
          name="kind"
          value={kind}
          onChange={setKind}
          searchThreshold={0}
          options={[
            { value: "release", label: "Tax payment", hint: "Money paid to the tax office; lowers the reserve" },
            { value: "manual", label: "Manual adjustment", hint: "Correct the reserve either way" },
          ]}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (TRY)" htmlFor="rs-amount">
          <AmountInput id="rs-amount" name="amount_minor" currency="TRY" />
        </Field>
        <Field label="Date" htmlFor="rs-date" hint="Empty = today.">
          <DatePicker id="rs-date" name="entry_date" />
        </Field>
      </div>
      <Field
        label="Effect on reserve"
        htmlFor="rs-dir"
        hint={kind === "manual" ? "Which way this adjustment moves the reserve." : "A tax payment always lowers the reserve."}
      >
        <Dropdown
          id="rs-dir"
          name="direction"
          defaultValue="decrease"
          disabled={kind !== "manual"}
          searchThreshold={0}
          options={[
            { value: "increase", label: "Add to reserve" },
            { value: "decrease", label: "Take from reserve" },
          ]}
        />
      </Field>
      <Field label="Note" htmlFor="rs-note">
        <Textarea id="rs-note" name="note" placeholder="e.g. Q3 geçici vergi" />
      </Field>
      <p className="text-[calc(13px*var(--text-scale,1))] text-faint">An estimate for planning, not tax advice.</p>
    </CreateForm>
  );
}
