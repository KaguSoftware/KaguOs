"use client";

import { useRouter } from "next/navigation";
import { CreateForm } from "@/components/ui/create";
import { Dropdown } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { usePendingPush } from "@/components/shell/route-progress";
import { CategoryDropdown, type CategoryOption } from "@/components/finance/shell";
import { saveCategory } from "@/lib/fin/actions/categories";
import { EXPENSE_GROUP_HINT, EXPENSE_GROUP_LABEL } from "@/lib/fin/groups";

const KIND_OPTIONS = [
  { value: "income", label: "Income" },
  { value: "expense", label: "Expense" },
  { value: "transfer", label: "Transfer", hint: "Never counted in profit" },
  { value: "equity", label: "Equity", hint: "Partner capital and draws; never counted in profit" },
];

const GROUP_OPTIONS = [
  { value: "", label: "Same as parent", hint: "Other expenses when there is no parent" },
  { value: "company_fee", label: EXPENSE_GROUP_LABEL.company_fee, hint: EXPENSE_GROUP_HINT.company_fee },
  { value: "subscription", label: EXPENSE_GROUP_LABEL.subscription, hint: EXPENSE_GROUP_HINT.subscription },
  { value: "other", label: EXPENSE_GROUP_LABEL.other, hint: EXPENSE_GROUP_HINT.other },
];

export function CategoryForm({
  category,
  categories,
}: {
  category?: CategoryOption;
  categories: CategoryOption[];
}) {
  const router = useRouter();
  const push = usePendingPush();
  return (
    <CreateForm
      action={saveCategory}
      fieldLabels={{ name: "Name" }}
      submitLabel={category ? "Save category" : "Add category"}
      onCancel={() => router.back()}
      onDone={() => push("/finance/settings/categories")}
    >
      {category && <input type="hidden" name="id" value={category.id} />}
      <Field label="Name" htmlFor="cat-name">
        <Input id="cat-name" name="name" maxLength={120} defaultValue={category?.name ?? ""} placeholder="e.g. Software & tools" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kind" htmlFor="cat-kind">
          <Dropdown id="cat-kind" name="kind" options={KIND_OPTIONS} defaultValue={category?.kind ?? "expense"} searchThreshold={0} />
        </Field>
        <Field label="Parent" htmlFor="cat-parent" hint="Leave empty for a top-level category.">
          <CategoryDropdown
            id="cat-parent"
            name="parent_id"
            categories={categories.filter((c) => c.id !== category?.id)}
            defaultValue={category?.parent_id ?? ""}
            noneLabel="Top level"
          />
        </Field>
      </div>
      <Field label="Expense group" htmlFor="cat-group" hint="Expenses only: where this category's spending is totalled.">
        <Dropdown
          id="cat-group"
          name="expense_group"
          options={GROUP_OPTIONS}
          defaultValue={category?.expense_group ?? ""}
          searchThreshold={0}
        />
      </Field>
      <Field label="Order" htmlFor="cat-order" hint="Lower numbers come first among siblings.">
        <NumberInput id="cat-order" name="sort_order" decimals={0} defaultValue={category?.sort_order ?? 0} />
      </Field>
    </CreateForm>
  );
}
