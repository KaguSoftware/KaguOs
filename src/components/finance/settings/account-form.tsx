"use client";

import { useRouter } from "next/navigation";
import { CreateForm } from "@/components/ui/create";
import { DatePicker } from "@/components/ui/date-picker";
import { Dropdown } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { usePendingPush } from "@/components/shell/route-progress";
import { AmountInput, CurrencyDropdown } from "@/components/finance/shell";
import { saveAccount } from "@/lib/fin/actions/accounts";
import type { FinAccount } from "@/lib/fin/types";

const KIND_OPTIONS = [
  { value: "bank", label: "Bank account" },
  { value: "cash", label: "Cash" },
  { value: "provider", label: "Payment provider", hint: "Stripe, iyzico…" },
  { value: "card", label: "Card" },
  { value: "other", label: "Other" },
];

export function AccountForm({ account, currencies }: { account?: FinAccount; currencies: string[] }) {
  const router = useRouter();
  const push = usePendingPush();
  return (
    <CreateForm
      action={saveAccount}
      fieldLabels={{ name: "Name", opening_balance_minor: "Opening balance" }}
      submitLabel={account ? "Save account" : "Add account"}
      onCancel={() => router.back()}
      onDone={() => push("/finance/settings/accounts")}
    >
      {account && <input type="hidden" name="id" value={account.id} />}
      <Field label="Name" htmlFor="acc-name">
        <Input id="acc-name" name="name" maxLength={120} defaultValue={account?.name ?? ""} placeholder="e.g. Garanti TRY" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type" htmlFor="acc-kind">
          <Dropdown id="acc-kind" name="kind" options={KIND_OPTIONS} defaultValue={account?.kind ?? "bank"} searchThreshold={0} />
        </Field>
        <Field label="Currency" htmlFor="acc-currency" hint={account ? "Locked once the account has transactions." : undefined}>
          <CurrencyDropdown id="acc-currency" name="currency" currencies={currencies} defaultValue={account?.currency ?? "TRY"} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Opening balance" htmlFor="acc-opening" hint="What was in it on the opening date.">
          <AmountInput id="acc-opening" name="opening_balance_minor" defaultMinor={account?.opening_balance_minor ?? null} />
        </Field>
        <Field label="Opening date" htmlFor="acc-date">
          <DatePicker id="acc-date" name="opening_date" defaultValue={account?.opening_date ?? ""} />
        </Field>
      </div>
      <Field label="Notes" htmlFor="acc-notes">
        <Textarea id="acc-notes" name="notes" rows={3} maxLength={1000} defaultValue={account?.notes ?? ""} />
      </Field>
    </CreateForm>
  );
}
