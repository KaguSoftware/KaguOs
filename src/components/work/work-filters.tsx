"use client";

import { useScrollFade } from "@/lib/use-scroll-fade";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Check, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dropdown, type DropdownOption } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { haptic } from "@/lib/native-bridge";
import { cn } from "@/lib/utils";

/**
 * URL-backed filter state for the Work tabs. Each tab namespaces its params
 * (e.g. `p_status`, `i_sort`) so Projects and Ideas filters coexist in one URL
 * and survive tab switches. Filtering itself is client-side — the panels already
 * hold every row (see the "fetch all, switch client-side" pattern in HANDOFF) —
 * so changing a filter never hits the network; we only rewrite the query string
 * with replaceState for shareable, refresh-proof links.
 */
export type FilterState = {
  q: string;
  status: string; // "" = all
  sector: string;
  type: string;
  owner: string; // "" = anyone, "me" = mine
  sort: string;
};

/**
 * Last-used filters, cached per browser and per tab prefix so the Work tabs
 * reopen the way you left them — the URL alone only preserves the view across
 * a literal reload, not across navigating away and back via the sidebar.
 *
 * ⚠️ `q` is deliberately NOT cached: a search is a momentary drill-down, and
 * replaying last week's query would open the tab mysteriously narrowed.
 */
const STORAGE_PREFIX = "kagu-work-filters-";
const DURABLE_FIELDS = ["status", "sector", "type", "owner", "sort"] as const;

export function useWorkFilters(prefix: string, defaultSort: string) {
  const params = useSearchParams();
  const pathname = usePathname();
  const key = (k: string) => `${prefix}_${k}`;
  const storageKey = STORAGE_PREFIX + prefix;

  const state: FilterState = {
    q: params.get(key("q")) ?? "",
    status: params.get(key("status")) ?? "",
    sector: params.get(key("sector")) ?? "",
    type: params.get(key("type")) ?? "",
    owner: params.get(key("owner")) ?? "",
    sort: params.get(key("sort")) ?? defaultSort,
  };

  const set = useCallback(
    (patch: Partial<FilterState>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        const full = key(k);
        // Drop defaults from the URL so a clean state has a clean link.
        if (!v || (k === "sort" && v === defaultSort)) next.delete(full);
        else next.set(full, v);
      }
      const qs = next.toString();
      // replaceState (not router.push) keeps it a pure client update — no
      // navigation, no server round-trip, consistent with the instant tabs.
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
      // Cache the durable fields so the view survives leaving the page.
      try {
        const merged = { ...state, ...patch };
        window.localStorage.setItem(
          storageKey,
          JSON.stringify(
            Object.fromEntries(DURABLE_FIELDS.map((f) => [f, merged[f]]))
          )
        );
      } catch {}
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params, pathname, prefix, defaultSort]
  );

  // Restore the cache when the URL arrives bare. After paint (rAF) — the
  // server render has no localStorage, so an earlier write would mismatch
  // hydration (same pattern as the debug board / brainstorm trail). Reads
  // window.location rather than the `params` snapshot: both tabs' hooks
  // restore in the same frame, and building from the mount-time snapshot
  // would drop the keys the other tab just wrote.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const current = new URLSearchParams(window.location.search);
        for (const k of current.keys()) {
          if (k.startsWith(`${prefix}_`)) return; // an explicit link wins
        }
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) return;
        const saved = JSON.parse(raw) as Record<string, unknown>;
        let touched = false;
        for (const field of DURABLE_FIELDS) {
          const v = saved[field];
          // Defaults stay out of the URL, same as `set` above.
          if (typeof v !== "string" || !v) continue;
          if (field === "sort" && v === defaultSort) continue;
          current.set(`${prefix}_${field}`, v);
          touched = true;
        }
        if (!touched) return;
        const qs = current.toString();
        window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
      } catch {
        // Malformed storage — just the defaults.
      }
    });
    return () => cancelAnimationFrame(frame);
    // Mount-only: a one-time adoption, not a subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active =
    Boolean(state.q || state.status || state.sector || state.type || state.owner);

  const clear = useCallback(() => {
    set({ q: "", status: "", sector: "", type: "", owner: "" });
  }, [set]);

  return { state, set, active, clear };
}

/** A small pill toggle row — used for status filters and the owner toggle. */
export function ChipRow({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: { value: string; label: string; count?: number }[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const rowRef = useScrollFade<HTMLDivElement>(value);
  return (
    <div
      ref={rowRef} className={cn("flex flex-wrap items-center gap-1", className)} role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value || "all"}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(selected && opt.value ? "" : opt.value)}
            className={cn(
              "chrome pressable inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors duration-150",
              // Touch: a 36px chip with a 44px hit area (the ::after reaches
              // 4px above and below), same recipe as the small Button.
              "touch:relative touch:h-9 touch:px-3.5 touch:text-[calc(13px*var(--text-scale,1))] touch:after:absolute touch:after:-inset-y-1 touch:after:inset-x-0 touch:after:content-['']",
              selected
                ? "border-primary/40 bg-primary/10 text-primary-dim"
                : "border-line text-muted hover:border-line-strong hover:text-ink"
            )}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span
                className={cn(
                  "font-mono tabular-nums text-[calc(11px*var(--text-scale,1))] touch:text-xs",
                  selected ? "text-primary-dim" : "text-faint"
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The full filter toolbar: search + status chips + sector/type/owner/sort
 * dropdowns + a clear affordance. Composable — callers pass the option lists
 * that make sense for their tab (Projects vs Ideas differ on status + sort).
 *
 * Below md the four dropdowns would stack full width before any content, so
 * they move into a Sheet behind one "Filter" button next to the search (its
 * badge counts the sheet's filters that are on). Inside it the options are
 * listed inline as grouped rows (a check on the chosen one) and Owner is a
 * Segmented, so one choice is one tap, not a sheet on top of the sheet.
 * Search and the status chips stay inline; the chips scroll sideways on one
 * line. Same state, same URL: the sheet's rows call the same `set`.
 */
export function FilterBar({
  filters,
  statusOptions,
  sectorOptions,
  typeOptions,
  sortOptions,
  showOwner,
  searchPlaceholder,
  resultCount,
  totalCount,
}: {
  filters: ReturnType<typeof useWorkFilters>;
  statusOptions: { value: string; label: string; count?: number }[];
  sectorOptions: DropdownOption[];
  typeOptions: DropdownOption[];
  sortOptions: DropdownOption[];
  showOwner: boolean;
  searchPlaceholder: string;
  resultCount: number;
  totalCount: number;
}) {
  const { state, set, active, clear } = filters;
  const [sheetOpen, setSheetOpen] = useState(false);

  const sectorWithAll = useMemo(
    () => [{ value: "", label: "All sectors" }, ...sectorOptions],
    [sectorOptions]
  );
  const typeWithAll = useMemo(
    () => [{ value: "", label: "All types" }, ...typeOptions],
    [typeOptions]
  );
  const ownerOptions = [
    { value: "", label: "Anyone" },
    { value: "me", label: "Mine" },
  ];

  // What the phone's Filter button hides: the filters inside its sheet.
  // (Search and status are visible inline, so they don't count.)
  const sheetCount =
    Number(Boolean(state.sector)) +
    Number(Boolean(state.type)) +
    Number(showOwner && Boolean(state.owner));

  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint"
            aria-hidden
          />
          <Input
            enterKeyHint="search"
            value={state.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder={searchPlaceholder}
            aria-label="Search"
            className="pl-8"
          />
        </div>
        <Button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          className="md:hidden"
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          Filter
          {sheetCount > 0 && (
            <span className="grid min-w-5 place-items-center rounded-full bg-primary/15 px-1.5 font-mono text-xs tabular-nums text-primary-dim">
              {sheetCount}
            </span>
          )}
        </Button>
        <Dropdown
          options={sortOptions}
          value={state.sort}
          onChange={(v) => set({ sort: v })}
          className="w-full max-md:hidden sm:w-44"
        />
        <Dropdown
          options={sectorWithAll}
          value={state.sector}
          onChange={(v) => set({ sector: v })}
          placeholder="All sectors"
          className="w-full max-md:hidden sm:w-40"
        />
        <Dropdown
          options={typeWithAll}
          value={state.type}
          onChange={(v) => set({ type: v })}
          placeholder="All types"
          className="w-full max-md:hidden sm:w-40"
        />
        {showOwner && (
          <Dropdown
            options={ownerOptions}
            value={state.owner}
            onChange={(v) => set({ owner: v })}
            className="w-full max-md:hidden sm:w-32"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChipRow
          options={statusOptions}
          value={state.status}
          onChange={(v) => set({ status: v })}
          ariaLabel="Filter by status"
          className="max-md:w-full max-md:flex-nowrap max-md:overflow-x-auto max-md:py-1 scrollbar-none max-md:data-[overflow]:[mask-image:linear-gradient(to_right,transparent,black_1.25rem,black_calc(100%-1.25rem),transparent)]"
        />
        <div className="flex items-center gap-3">
          {active && (
            <span className="font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs tabular-nums text-faint">
              {resultCount} / {totalCount}
            </span>
          )}
          {active && (
            <button
              type="button"
              onClick={clear}
              className="chrome pressable inline-flex items-center gap-1 text-[calc(11px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:text-ink touch:min-h-11 touch:px-2 touch:text-xs"
            >
              <X className="size-3" aria-hidden />
              Clear
            </button>
          )}
        </div>
      </div>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Filter"
        footer={
          <div className="flex gap-2">
            {sheetCount > 0 && (
              <Button
                type="button"
                onClick={() => set({ sector: "", type: "", owner: "" })}
              >
                Reset
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              className="flex-1"
              onClick={() => setSheetOpen(false)}
            >
              Done
            </Button>
          </div>
        }
      >
        <div className="space-y-5 pb-2">
          {showOwner && (
            <section>
              {/* Same small header as the ListGroups below. */}
              <h3 className="chrome px-4 pb-1.5 text-xs font-medium uppercase tracking-wide text-faint">
                Owner
              </h3>
              <Segmented
                options={ownerOptions.map((o) => ({ key: o.value, label: o.label }))}
                value={state.owner}
                onChange={(v) => set({ owner: v })}
                label="Owner"
                className="w-full [&>button]:flex-1"
              />
            </section>
          )}
          <OptionGroup
            header="Sort by"
            options={sortOptions}
            value={state.sort}
            onChange={(v) => set({ sort: v })}
          />
          <OptionGroup
            header="Sector"
            options={sectorWithAll}
            value={state.sector}
            onChange={(v) => set({ sector: v })}
          />
          <OptionGroup
            header="Type"
            options={typeWithAll}
            value={state.type}
            onChange={(v) => set({ type: v })}
          />
        </div>
      </Sheet>
    </div>
  );
}

/**
 * One single-choice filter inside the phone's Filter sheet: every option as a
 * row, the chosen one checked. Picking applies at once (the sheet's Done just
 * closes it), the same as the desktop dropdowns.
 */
function OptionGroup({
  header,
  options,
  value,
  onChange,
}: {
  header: string;
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <ListGroup header={header}>
      <div role="group" aria-label={header} className="divide-y divide-line">
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <ListCell
              key={opt.value || "all"}
              title={opt.label}
              onClick={() => {
                if (selected) return;
                haptic("light");
                onChange(opt.value);
              }}
              trailing={
                selected ? (
                  <>
                    <Check className="size-4 text-primary-dim" aria-hidden />
                    <span className="sr-only">Selected</span>
                  </>
                ) : null
              }
            />
          );
        })}
      </div>
    </ListGroup>
  );
}
