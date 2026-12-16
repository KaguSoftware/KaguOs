"use client";

import { useRouter } from "next/navigation";
import { CreateForm } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Dropdown } from "@/components/ui/dropdown";
import { EmailInput } from "@/components/ui/typed-inputs";
import { updateCounterparty } from "@/lib/fin/actions/counterparties";
import type { FinCounterparty } from "@/lib/fin/types";
import { CURRENCY_NAMES } from "@/components/finance/shell";

export function ClientForm({
  counterparty,
  currencies,
  marketingClients,
}: {
  counterparty: FinCounterparty;
  currencies: string[];
  marketingClients: { id: string; name: string }[];
}) {
  const router = useRouter();
  return (
    <CreateForm
      action={updateCounterparty}
      fieldLabels={{}}
      submitLabel="Save client"
      onCancel={() => router.back()}
    >
      <input type="hidden" name="id" value={counterparty.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="cp-name">
          <Input id="cp-name" name="name" maxLength={200} defaultValue={counterparty.name} />
        </Field>
        <Field label="Type" htmlFor="cp-type">
          <Dropdown
            id="cp-type"
            name="type"
            defaultValue={counterparty.type}
            searchThreshold={0}
            options={[
              { value: "client", label: "Client", hint: "We invoice them" },
              { value: "vendor", label: "Vendor", hint: "We pay them" },
              { value: "both", label: "Both" },
            ]}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tax ID" htmlFor="cp-tax" hint="Vergi no / TCKN, optional.">
          <Input id="cp-tax" name="tax_id" maxLength={40} defaultValue={counterparty.tax_id ?? ""} inputMode="numeric" />
        </Field>
        <Field label="Email" htmlFor="cp-email">
          <EmailInput id="cp-email" name="email" defaultValue={counterparty.email ?? ""} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Default currency" htmlFor="cp-cur">
          <Dropdown
            id="cp-cur"
            name="default_currency"
            defaultValue={counterparty.default_currency ?? ""}
            searchThreshold={0}
            options={[
              { value: "", label: "No default" },
              ...currencies.map((c) => ({
                value: c,
                label: CURRENCY_NAMES[c] ? `${c} · ${CURRENCY_NAMES[c]}` : c,
              })),
            ]}
          />
        </Field>
        <Field label="Marketing client" htmlFor="cp-link" hint="Link to the KaguOS Marketing client of the same company.">
          <Dropdown
            id="cp-link"
            name="client_id"
            defaultValue={counterparty.client_id ?? ""}
            options={[{ value: "", label: "Not linked" }, ...marketingClients.map((c) => ({ value: c.id, label: c.name }))]}
          />
        </Field>
      </div>
      <Field label="Notes" htmlFor="cp-notes">
        <Textarea id="cp-notes" name="notes" rows={3} maxLength={2000} defaultValue={counterparty.notes ?? ""} />
      </Field>
    </CreateForm>
  );
}
