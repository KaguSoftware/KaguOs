"use client";

import { useMemo } from "react";
import { Dropdown } from "@/components/ui/dropdown";
import type { DropdownOption } from "@/components/ui/dropdown";
import type { CategoryKind, ExpenseGroup } from "@/lib/fin/types";

type Common = {
  name?: string;
  id?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  className?: string;
  disabled?: boolean;
  /** Offer a leading "none" option (value ""). Default true. */
  allowNone?: boolean;
  noneLabel?: string;
  placeholder?: string;
};

function withNone(
  options: DropdownOption[],
  allowNone: boolean | undefined,
  noneLabel: string
): DropdownOption[] {
  return allowNone === false ? options : [{ value: "", label: noneLabel }, ...options];
}

export const CURRENCY_NAMES: Record<string, string> = {
  TRY: "Turkish lira",
  USD: "US dollar",
  EUR: "Euro",
  GBP: "Pound sterling",
  CHF: "Swiss franc",
};

/** Enabled currencies (fin_settings.enabled_currencies). `allowNone` adds an "All" row for filters. */
export function CurrencyDropdown({
  currencies,
  allowNone = false,
  noneLabel = "All currencies",
  ...rest
}: Common & { currencies: string[] }) {
  const options = useMemo(
    () =>
      withNone(
        currencies.map((c) => ({
          value: c,
          label: CURRENCY_NAMES[c] ? `${c} · ${CURRENCY_NAMES[c]}` : c,
        })),
        allowNone,
        noneLabel
      ),
    [currencies, allowNone, noneLabel]
  );
  return <Dropdown {...rest} options={options} searchThreshold={0} />;
}

export type AccountOption = {
  id: string;
  name: string;
  currency: string;
  archived_at?: string | null;
};

/** Accounts, showing their currency as the hint. Archived ones are hidden. */
export function AccountDropdown({
  accounts,
  allowNone,
  noneLabel = "No account",
  ...rest
}: Common & { accounts: AccountOption[] }) {
  const options = useMemo(
    () =>
      withNone(
        accounts
          .filter((a) => !a.archived_at || a.id === (rest.value ?? rest.defaultValue))
          .map((a) => ({ value: a.id, label: a.name, hint: a.currency })),
        allowNone,
        noneLabel
      ),
    [accounts, allowNone, noneLabel, rest.value, rest.defaultValue]
  );
  return <Dropdown {...rest} options={options} placeholder={rest.placeholder ?? "Choose an account…"} />;
}

export type CategoryOption = {
  id: string;
  name: string;
  kind: CategoryKind;
  parent_id: string | null;
  sort_order?: number;
  archived_at?: string | null;
  expense_group?: ExpenseGroup | null;
};

/** Depth-first flatten so children follow their parent, indented in the label. */
export function flattenCategories(categories: CategoryOption[]) {
  const byParent = new Map<string | null, CategoryOption[]>();
  const ids = new Set(categories.map((c) => c.id));
  for (const c of categories) {
    // An orphan (parent archived out of the list) surfaces at the root.
    const key = c.parent_id && ids.has(c.parent_id) ? c.parent_id : null;
    const list = byParent.get(key) ?? [];
    list.push(c);
    byParent.set(key, list);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name));
  }
  const out: { category: CategoryOption; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const c of byParent.get(parent) ?? []) {
      out.push({ category: c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

const KIND_HINT: Record<CategoryKind, string> = {
  income: "Income",
  expense: "Expense",
  transfer: "Transfer",
  equity: "Equity",
};

/**
 * The category tree as an indented list. `kinds` narrows it (a money-in entry
 * offers income + equity; money-out offers expense + equity; …).
 */
export function CategoryDropdown({
  categories,
  kinds,
  allowNone,
  noneLabel = "No category",
  ...rest
}: Common & { categories: CategoryOption[]; kinds?: CategoryKind[] }) {
  const options = useMemo(() => {
    const current = rest.value ?? rest.defaultValue;
    const visible = categories.filter(
      (c) =>
        (!c.archived_at || c.id === current) && (!kinds || kinds.includes(c.kind) || c.id === current)
    );
    return withNone(
      flattenCategories(visible).map(({ category, depth }) => ({
        value: category.id,
        label: `${depth > 0 ? " ".repeat(depth) + "↳ " : ""}${category.name}`,
        hint: KIND_HINT[category.kind],
      })),
      allowNone,
      noneLabel
    );
  }, [categories, kinds, allowNone, noneLabel, rest.value, rest.defaultValue]);
  return <Dropdown {...rest} options={options} placeholder={rest.placeholder ?? "Choose a category…"} />;
}

export type CounterpartyOption = {
  id: string;
  name: string;
  type?: "client" | "vendor" | "both";
  archived_at?: string | null;
};

/** Clients and vendors together; the type is the hint. */
export function CounterpartyDropdown({
  counterparties,
  allowNone,
  noneLabel = "No counterparty",
  ...rest
}: Common & { counterparties: CounterpartyOption[] }) {
  const options = useMemo(
    () =>
      withNone(
        counterparties
          .filter((c) => !c.archived_at || c.id === (rest.value ?? rest.defaultValue))
          .map((c) => ({ value: c.id, label: c.name, hint: c.type })),
        allowNone,
        noneLabel
      ),
    [counterparties, allowNone, noneLabel, rest.value, rest.defaultValue]
  );
  return <Dropdown {...rest} options={options} placeholder={rest.placeholder ?? "Choose…"} />;
}

export type ProjectOption = { id: string; name: string; archived_at?: string | null };

export function ProjectDropdown({
  projects,
  allowNone,
  noneLabel = "No project",
  ...rest
}: Common & { projects: ProjectOption[] }) {
  const options = useMemo(
    () =>
      withNone(
        projects
          .filter((p) => !p.archived_at || p.id === (rest.value ?? rest.defaultValue))
          .map((p) => ({ value: p.id, label: p.name })),
        allowNone,
        noneLabel
      ),
    [projects, allowNone, noneLabel, rest.value, rest.defaultValue]
  );
  return <Dropdown {...rest} options={options} placeholder={rest.placeholder ?? "Choose a project…"} />;
}
