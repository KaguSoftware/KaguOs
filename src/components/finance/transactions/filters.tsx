"use client";

import { useCallback, useId, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePathname, useSearchParams } from "next/navigation";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { Button } from "@/components/ui/button";
import { usePendingPush } from "@/components/shell/route-progress";
import {
  AccountDropdown,
  CategoryDropdown,
  CounterpartyDropdown,
  CurrencyDropdown,
  ProjectDropdown,
  type AccountOption,
  type CategoryOption,
  type CounterpartyOption,
  type ProjectOption,
} from "@/components/finance/shell";

const STATUS_OPTIONS = [
  { value: "", label: "Posted and pending" },
  { value: "posted", label: "Posted" },
  { value: "pending", label: "Pending" },
  { value: "void", label: "Void" },
];

const FILTER_KEYS = ["from", "to", "account", "category", "counterparty", "project", "currency", "status"] as const;

/**
 * URL-backed filters: the address bar IS the state, so a filtered list can be
 * bookmarked, shared between the two members, and survives refresh. Any change
 * drops the page back to 1.
 */
export function TransactionFilters({
  accounts,
  categories,
  counterparties,
  projects,
  currencies,
}: {
  accounts: AccountOption[];
  categories: CategoryOption[];
  counterparties: CounterpartyOption[];
  projects: ProjectOption[];
  currencies: string[];
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const push = usePendingPush();
  const panelId = useId();

  const set = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(params.toString());
      if (value) next.set(key, value);
      else next.delete(key);
      next.delete("page");
      const qs = next.toString();
      push(qs ? `${pathname}?${qs}` : pathname);
    },
    [params, pathname, push]
  );

  const get = (k: string) => params.get(k) ?? "";
  const [open, setOpen] = useState(false);

  // Each active filter as a removable chip, so what's applied is readable at a
  // glance without opening anything. Names, not ids; dates in plain words.
  const nameOf = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? "Unknown";
  const day = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const chips: { key: string; label: string }[] = [];
  if (get("from") && get("to")) chips.push({ key: "from,to", label: `${day(get("from"))} – ${day(get("to"))}` });
  else if (get("from")) chips.push({ key: "from", label: `From ${day(get("from"))}` });
  else if (get("to")) chips.push({ key: "to", label: `Until ${day(get("to"))}` });
  if (get("account")) chips.push({ key: "account", label: nameOf(accounts, get("account")) });
  if (get("category")) chips.push({ key: "category", label: nameOf(categories, get("category")) });
  if (get("counterparty")) chips.push({ key: "counterparty", label: nameOf(counterparties, get("counterparty")) });
  if (get("project")) chips.push({ key: "project", label: nameOf(projects, get("project")) });
  if (get("currency")) chips.push({ key: "currency", label: `In ${get("currency")}` });
  if (get("status")) chips.push({ key: "status", label: STATUS_OPTIONS.find((s) => s.value === get("status"))?.label ?? get("status") });

  const clear = (keys: string) => {
    const next = new URLSearchParams(params.toString());
    keys.split(",").forEach((k) => next.delete(k));
    next.delete("page");
    const qs = next.toString();
    push(qs ? `${pathname}?${qs}` : pathname);
  };
  const count = FILTER_KEYS.filter((k) => params.get(k)).length;

  return (
    <div className="mb-4">
      {/* One quiet row: the Filters button, then what's applied. The eight
          controls live one level down, so the list is the first thing you see. */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
        >
          <SlidersHorizontal className="size-3.5" aria-hidden />
          Filters
          {count > 0 && (
            <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[11px] leading-[18px] font-medium text-primary-ink tabular-nums">
              {count}
            </span>
          )}
        </Button>
        {chips.map((c) => (
          <span
            key={c.key}
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-raised py-1 pr-1 pl-3 text-[calc(13px*var(--text-scale,1))] text-ink"
          >
            <span className="max-w-56 truncate">{c.label}</span>
            <button
              type="button"
              aria-label={`Remove filter: ${c.label}`}
              onClick={() => clear(c.key)}
              className="pressable relative grid size-5 place-items-center rounded-full text-faint after:absolute after:-inset-3 after:content-[''] hover:bg-line hover:text-ink"
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        {chips.length > 1 && (
          <Button variant="ghost" size="sm" onClick={() => push(pathname)}>
            Clear all
          </Button>
        )}
      </div>

      <div
        id={panelId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="overflow-hidden">
          <div className="grid gap-3 pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <DatePicker name="from" ariaLabel="From date" placeholder="From date" value={get("from")} onChange={(v) => set("from", v)} />
            <DatePicker name="to" ariaLabel="To date" placeholder="To date" value={get("to")} onChange={(v) => set("to", v)} />
            <AccountDropdown accounts={accounts} value={get("account")} onChange={(v) => set("account", v)} noneLabel="All accounts" />
            <CategoryDropdown categories={categories} value={get("category")} onChange={(v) => set("category", v)} noneLabel="All categories" />
            <CounterpartyDropdown
              counterparties={counterparties}
              value={get("counterparty")}
              onChange={(v) => set("counterparty", v)}
              noneLabel="All clients and vendors"
            />
            <ProjectDropdown projects={projects} value={get("project")} onChange={(v) => set("project", v)} noneLabel="All projects" />
            <CurrencyDropdown currencies={currencies} allowNone value={get("currency")} onChange={(v) => set("currency", v)} />
            <Dropdown options={STATUS_OPTIONS} value={get("status")} onChange={(v) => set("status", v)} searchThreshold={0} />
          </div>
        </div>
      </div>
    </div>
  );
}