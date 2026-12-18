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
import { addPartnerEntryAction } from "@/lib/fin/actions/partners";

const KINDS = [
  { value: "capital_in", label: "Capital in", hint: "A partner put money into the company" },
  { value: "draw", label: "Draw", hint: "A partner took money out" },
  { value: "adjustment", label: "Adjustment", hint: "A correction to the balance" },
];

/** Dedicated create surface for a partner ledger entry. Amounts are TRY. */
export function PartnerEntryForm({ partners }: { partners: { id: string; name: string }[] }) {
  const router = useRouter();
  const push = usePendingPush();
  const [kind, setKind] = useState("capital_in");
  return (
    <CreateForm
      action={addPartnerEntryAction}
      fieldLabels={{ partner_id: "Partner", amount_minor: "Amount", entry_date: "Date", note: "Note" }}
      submitLabel="Record entry"
      onCancel={() => router.back()}
      onDone={() => push("/finance/partners")}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Partner" htmlFor="pe-partner">
          <Dropdown
            id="pe-partner"
            name="partner_id"
            options={partners.map((p) => ({ value: p.id, label: p.name }))}
            defaultValue={partners.length === 1 ? partners[0].id : ""}
            searchThreshold={0}
          />
        </Field>
        <Field label="Entry" htmlFor="pe-kind">
          <Dropdown id="pe-kind" name="kind" options={KINDS} value={kind} onChange={setKind} searchThreshold={0} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (TRY)" htmlFor="pe-amount">
          <AmountInput id="pe-amount" name="amount_minor" currency="TRY" />
        </Field>
        <Field label="Date" htmlFor="pe-date" hint="Empty = today.">
          <DatePicker id="pe-date" name="entry_date" />
        </Field>
      </div>
      <Field
        label="Effect on balance"
        htmlFor="pe-direction"
        hint={kind === "adjustment" ? "Which way this correction moves the balance." : "Only an adjustment can go either way."}
      >
        <Dropdown
          id="pe-direction"
          name="direction"
          defaultValue="increase"
          disabled={kind !== "adjustment"}
          searchThreshold={0}
          options={[
            { value: "increase", label: "Company owes partner more" },
            { value: "decrease", label: "Company owes partner less" },
          ]}
        />
      </Field>
      <Field label="Note" htmlFor="pe-note">
        <Textarea id="pe-note" name="note" placeholder="What this was for" />
      </Field>
    </CreateForm>
  );
}
