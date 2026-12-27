"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Sheet, labelTextFor, sheetRowClass } from "@/components/ui/sheet";
import { haptic } from "@/lib/native-bridge";
import { usePopoverDismiss } from "@/lib/use-popover-dismiss";
import { usePopoverSide } from "@/lib/use-popover-side";
import { useIsTouch } from "@/lib/use-touch";
import { buttonClasses, cn } from "@/lib/utils";

export type DropdownOption = {
  value: string;
  label: string;
  hint?: string;
  /**
   * How many things this option matches — rendered right-aligned and mono, as a
   * fact about the data rather than part of the label. Deliberately NOT `hint`:
   * a hint is a second line of prose under the label, while a count has to sit
   * on the baseline where the eye can compare it down the column.
   * `0` is meaningful ("nobody holds any") and is shown, not hidden.
   */
  count?: number;
};

/**
 * KaguOs custom dropdown — button + listbox popover, full keyboard support.
 * Carries its value through a hidden input so plain FormData forms work.
 *
 * On touch the options open in a bottom Sheet instead (50px rows, a check on
 * the selected one, Cancel), titled with the field's <label> when it has one.
 * The filter box still appears for long lists but is never focused for you:
 * on a phone that would throw the keyboard over the list you came to read.
 */
export function Dropdown({
  name,
  id,
  options,
  defaultValue,
  value: controlledValue,
  onChange,
  placeholder = "Choose…",
  className,
  disabled,
  searchThreshold = 6,
  searchPlaceholder = "Filter…",
}: {
  name?: string;
  id?: string;
  options: DropdownOption[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  /** Show a local filter box once the list is at least this long. 0 disables it. */
  searchThreshold?: number;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [internal, setInternal] = useState(defaultValue ?? "");
  const value = controlledValue ?? internal;
  const [active, setActive] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value))
  );
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const valueId = useId();
  const touch = useIsTouch();
  const [sheetTitle, setSheetTitle] = useState<string>();
  // Open upward when the trigger is near the bottom of the window — otherwise
  // the menu lands below the fold and every pick costs a scroll.
  const side = usePopoverSide(rootRef, open && !touch);

  const searchable = searchThreshold > 0 && options.length >= searchThreshold;

  // Filter locally on label + hint. Instant, no network — the whole option set
  // is already in memory.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.hint?.toLowerCase().includes(q)
    );
  }, [options, query]);

  const selected = options.find((o) => o.value === value);
  const activeId = filtered[active] ? `${listboxId}-${active}` : undefined;

  usePopoverDismiss(open && !touch, rootRef, triggerRef, () => setOpen(false));

  // Keep the highlighted row visible, scrolling the list only: scrollIntoView
  // would also scroll the page when the popover hangs past the fold.
  useEffect(() => {
    if (open && !touch && listRef.current) {
      const el = listRef.current.children[active] as HTMLElement | undefined;
      if (el) scrollWithinList(listRef.current, el);
    }
  }, [open, active, touch]);

  // Focus the filter box, or the list itself when there is none: screen readers
  // follow the highlighted option only on the element that has focus.
  // Focusing is a DOM side-effect, so it stays in an effect —
  // but the state resets (query/active) happen in setOpenState below, NOT here,
  // to avoid a setState-in-effect cascade (react-hooks/set-state-in-effect).
  // Desktop only: on touch, focus would raise the keyboard uninvited.
  useEffect(() => {
    if (open && !touch) {
      requestAnimationFrame(() =>
        searchable
          ? searchRef.current?.focus()
          : listRef.current?.focus({ preventScroll: true })
      );
    }
  }, [open, searchable, touch]);

  // Keep the highlighted row valid as the filtered list shrinks/grows. Done
  // DURING RENDER (tracking the previous length), not in an effect — the same
  // pattern the rest of the app uses to avoid a stale paint. See HANDOFF perf note.
  const [seenLen, setSeenLen] = useState(filtered.length);
  if (seenLen !== filtered.length) {
    setSeenLen(filtered.length);
    if (active > filtered.length - 1) setActive(Math.max(0, filtered.length - 1));
  }

  // Single entry point for open/close so the on-open resets live here, not in an
  // effect. Opening clears the filter and points the highlight at the selection.
  function setOpenState(next: boolean) {
    if (next) {
      setQuery("");
      setActive(Math.max(0, options.findIndex((o) => o.value === value)));
      setSheetTitle(labelTextFor(id));
    }
    setOpen(next);
  }

  function select(option: DropdownOption) {
    // Before onChange, which may move focus on purpose. (The sheet hands focus
    // back itself.)
    if (!touch) triggerRef.current?.focus({ preventScroll: true });
    setInternal(option.value);
    onChange?.(option.value);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (disabled) return;
    switch (event.key) {
      case "Enter":
        event.preventDefault();
        if (open) {
          const option = filtered[active];
          if (option) select(option);
        } else {
          setOpenState(true);
        }
        break;
      case " ":
        // Space types into the search box when it's focused; only toggles the
        // menu when we're not searching (otherwise you can't type a space).
        if (!searchable || !open) {
          event.preventDefault();
          // The list has focus while open, and is about to unmount.
          if (open) triggerRef.current?.focus({ preventScroll: true });
          setOpenState(!open);
        }
        break;
      case "ArrowDown":
        event.preventDefault();
        if (!open) setOpenState(true);
        else setActive((i) => Math.min(filtered.length - 1, i + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (open) setActive((i) => Math.max(0, i - 1));
        break;
      case "Home":
        if (open && !searchable) {
          event.preventDefault();
          setActive(0);
        }
        break;
      case "End":
        if (open && !searchable) {
          event.preventDefault();
          setActive(filtered.length - 1);
        }
        break;
      case "Tab":
        // From the trigger, so Tab goes on to the next field: what has focus
        // now is about to unmount.
        if (open) triggerRef.current?.focus({ preventScroll: true });
        setOpen(false);
        break;
    }
  }

  return (
    <div ref={rootRef} className={cn("relative", className)} onKeyDown={onKeyDown}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => setOpenState(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        // The field's <label> replaces this button's text as its name, so the
        // chosen value has to be read out separately.
        aria-describedby={id ? valueId : undefined}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-line bg-raised px-3 text-left text-sm transition-colors duration-150",
          "hover:border-line-strong disabled:pointer-events-none disabled:opacity-50",
          "chrome touch:h-11 touch:active:border-line-strong",
          selected ? "text-ink" : "text-muted"
        )}
      >
        <span id={valueId} className="truncate">
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-faint transition-transform duration-150",
            open && "rotate-180"
          )}
          aria-hidden
        />
      </button>

      <OptionsSheet
        open={touch && open}
        onClose={() => setOpen(false)}
        title={sheetTitle}
        label={sheetTitle ?? placeholder}
        listboxId={listboxId}
        options={filtered}
        isSelected={(o) => o.value === value}
        onPick={(o) => {
          haptic("light");
          select(o);
        }}
        search={
          searchable ? { query, setQuery, placeholder: searchPlaceholder } : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={buttonClasses("outline", "md", "w-full text-base")}
          >
            Cancel
          </button>
        }
      />

      {open && !touch && (
        <div
          className={cn(
            "absolute z-10 w-full animate-pop-in overflow-hidden rounded-md border border-line bg-raised/90 shadow-lg shadow-black/40 backdrop-blur-md",
            side === "top"
              ? "bottom-full mb-1 origin-bottom"
              : "top-full mt-1 origin-top"
          )}
        >
          {searchable && (
            <div className="flex items-center gap-2 border-b border-line px-2.5">
              <Search className="size-3.5 shrink-0 text-faint" aria-hidden />
              <input
                ref={searchRef}
                data-no-ring
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label="Filter options"
                role="combobox"
                aria-expanded
                aria-autocomplete="list"
                aria-controls={listboxId}
                aria-activedescendant={activeId}
                className="h-8 w-full bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
              />
            </div>
          )}
          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={sheetTitle ?? placeholder}
            aria-activedescendant={activeId}
            tabIndex={-1}
            data-no-ring
            className="max-h-56 overflow-y-auto py-1 outline-none"
          >
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-faint" role="presentation">
                No matches.
              </li>
            )}
            {filtered.map((option, index) => {
              const isSelected = option.value === value;
              return (
                <li
                  key={option.value}
                  id={`${listboxId}-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(option)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm",
                    index === active ? "bg-surface text-ink" : "text-muted"
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{option.label}</span>
                    {option.hint && (
                      <span className="block truncate text-xs text-faint">
                        {option.hint}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <Check className="size-3.5 shrink-0 text-primary-dim" aria-hidden />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Multi-select sibling of Dropdown — same button + popover shell, same keyboard
 * model, but the menu stays OPEN on pick and toggles values in a list.
 *
 * Separate component rather than a `multi` flag on Dropdown: the two differ in
 * value type (string vs string[]), in close-on-select, and in what the trigger
 * reads. Threading all three through one component makes every existing
 * single-select call site pay for a mode it never uses.
 *
 * Empty array means "no filter" (i.e. everything), which is what every caller
 * on the debug board wants — a filter nobody has touched shouldn't hide rows.
 */
export function MultiDropdown({
  id,
  options,
  values,
  onChange,
  /** Trigger text when nothing is picked — reads as "no filter applied". */
  placeholder,
  /** Plural noun for the "3 projects" summary once several are picked. */
  summaryNoun,
  label,
  className,
  disabled,
  searchThreshold = 6,
  searchPlaceholder = "Filter…",
}: {
  id?: string;
  options: DropdownOption[];
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
  summaryNoun: string;
  /** Accessible name — the trigger's own text is a value, not a label. */
  label: string;
  className?: string;
  disabled?: boolean;
  searchThreshold?: number;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const touch = useIsTouch();
  const side = usePopoverSide(rootRef, open && !touch);

  const searchable = searchThreshold > 0 && options.length >= searchThreshold;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) || o.hint?.toLowerCase().includes(q)
    );
  }, [options, query]);
  const activeId = filtered[active] ? `${listboxId}-${active}` : undefined;

  usePopoverDismiss(open && !touch, rootRef, triggerRef, () => setOpen(false));

  // Keep the highlighted row visible, scrolling the list only: scrollIntoView
  // would also scroll the page when the popover hangs past the fold.
  useEffect(() => {
    if (open && !touch && listRef.current) {
      const el = listRef.current.children[active] as HTMLElement | undefined;
      if (el) scrollWithinList(listRef.current, el);
    }
  }, [open, active, touch]);

  useEffect(() => {
    if (open && !touch) {
      requestAnimationFrame(() =>
        searchable
          ? searchRef.current?.focus()
          : listRef.current?.focus({ preventScroll: true })
      );
    }
  }, [open, searchable, touch]);

  // Same during-render clamp as Dropdown — keeps the highlight valid as the
  // filtered list shrinks, without a setState-in-effect cascade.
  const [seenLen, setSeenLen] = useState(filtered.length);
  if (seenLen !== filtered.length) {
    setSeenLen(filtered.length);
    if (active > filtered.length - 1) setActive(Math.max(0, filtered.length - 1));
  }

  function setOpenState(next: boolean) {
    if (next) {
      setQuery("");
      setActive(0);
    }
    setOpen(next);
  }

  /** Toggle one value, keeping the menu open so several can be picked at once. */
  function toggle(option: DropdownOption) {
    onChange(
      values.includes(option.value)
        ? values.filter((v) => v !== option.value)
        : [...values, option.value]
    );
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (disabled) return;
    switch (event.key) {
      case "Enter":
        event.preventDefault();
        if (open) {
          const option = filtered[active];
          if (option) toggle(option);
        } else {
          setOpenState(true);
        }
        break;
      case " ":
        if (!searchable || !open) {
          event.preventDefault();
          // The list has focus while open, and is about to unmount.
          if (open) triggerRef.current?.focus({ preventScroll: true });
          setOpenState(!open);
        }
        break;
      case "ArrowDown":
        event.preventDefault();
        if (!open) setOpenState(true);
        else setActive((i) => Math.min(filtered.length - 1, i + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (open) setActive((i) => Math.max(0, i - 1));
        break;
      case "Tab":
        // From the trigger, so Tab goes on to the next field: what has focus
        // now is about to unmount.
        if (open) triggerRef.current?.focus({ preventScroll: true });
        setOpen(false);
        break;
    }
  }

  // One pick reads as itself; several collapse to a count, so the trigger never
  // grows past its column ("Pet app, Site, Ledger…" is unreadable at w-36).
  const summary =
    values.length === 0
      ? placeholder
      : values.length === 1
        ? (options.find((o) => o.value === values[0])?.label ?? placeholder)
        : `${values.length} ${summaryNoun}`;

  return (
    <div ref={rootRef} className={cn("relative", className)} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => setOpenState(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={
          values.length > 0 ? `${label}: ${summary}` : `${label}: any`
        }
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-line bg-raised px-3 text-left text-sm transition-colors duration-150",
          "hover:border-line-strong disabled:pointer-events-none disabled:opacity-50",
          "chrome touch:h-11 touch:active:border-line-strong",
          values.length > 0 ? "text-ink" : "text-muted"
        )}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-faint transition-transform duration-150",
            open && "rotate-180"
          )}
          aria-hidden
        />
      </button>

      <OptionsSheet
        open={touch && open}
        onClose={() => setOpen(false)}
        title={label}
        label={label}
        multi
        listboxId={listboxId}
        options={filtered}
        isSelected={(o) => values.includes(o.value)}
        onPick={(o) => {
          haptic("light");
          toggle(o);
        }}
        search={
          searchable ? { query, setQuery, placeholder: searchPlaceholder } : undefined
        }
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              disabled={values.length === 0}
              onClick={() => onChange([])}
              className={buttonClasses("outline", "md", "flex-1 text-base")}
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={buttonClasses("primary", "md", "flex-1 text-base")}
            >
              Done
            </button>
          </div>
        }
      />

      {open && !touch && (
        <div
          className={cn(
            "absolute z-10 w-full min-w-44 animate-pop-in overflow-hidden rounded-md border border-line bg-raised/90 shadow-lg shadow-black/40 backdrop-blur-md",
            side === "top"
              ? "bottom-full mb-1 origin-bottom"
              : "top-full mt-1 origin-top"
          )}
        >
          {searchable && (
            <div className="flex items-center gap-2 border-b border-line px-2.5">
              <Search className="size-3.5 shrink-0 text-faint" aria-hidden />
              <input
                ref={searchRef}
                data-no-ring
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label="Filter options"
                role="combobox"
                aria-expanded
                aria-autocomplete="list"
                aria-controls={listboxId}
                aria-activedescendant={activeId}
                className="h-8 w-full bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
              />
            </div>
          )}
          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={label}
            aria-multiselectable
            aria-activedescendant={activeId}
            tabIndex={-1}
            data-no-ring
            className="max-h-56 overflow-y-auto py-1 outline-none"
          >
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-faint" role="presentation">
                No matches.
              </li>
            )}
            {filtered.map((option, index) => {
              const isSelected = values.includes(option.value);
              return (
                <li
                  key={option.value}
                  id={`${listboxId}-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => toggle(option)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm",
                    index === active ? "bg-surface text-ink" : "text-muted"
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{option.label}</span>
                    {option.hint && (
                      <span className="block truncate text-xs text-faint">
                        {option.hint}
                      </span>
                    )}
                  </span>
                  {/* Count then check, in a fixed order — the check mounting on
                      selection must not shove the number sideways. */}
                  <span className="flex shrink-0 items-center gap-2">
                    {option.count !== undefined && (
                      <span className="font-mono text-[calc(11px*var(--text-scale,1))] tabular-nums text-faint">
                        {option.count}
                      </span>
                    )}
                    <Check
                      className={cn(
                        "size-3.5 shrink-0 text-primary-dim",
                        !isSelected && "invisible"
                      )}
                      aria-hidden
                    />
                  </span>
                </li>
              );
            })}
          </ul>
          {values.length > 0 && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChange([])}
              className="w-full border-t border-line px-3 py-1.5 text-left text-xs text-muted transition-colors duration-150 hover:text-ink"
            >
              Clear selection
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The touch face of Dropdown / MultiDropdown: the same options as a list in a
 * bottom Sheet. 50px rows with the check at the end (the iOS idiom); the
 * filter box pins to the top while the list scrolls under it.
 */
function OptionsSheet({
  open,
  onClose,
  title,
  label,
  multi,
  listboxId,
  options,
  isSelected,
  onPick,
  search,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  label: string;
  multi?: boolean;
  listboxId: string;
  options: DropdownOption[];
  isSelected: (option: DropdownOption) => boolean;
  onPick: (option: DropdownOption) => void;
  search?: { query: string; setQuery: (q: string) => void; placeholder: string };
  footer: React.ReactNode;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} label={label} flush footer={footer}>
      {search && (
        <div className="sticky top-0 z-10 bg-raised px-4 pb-2">
          <label className="flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3">
            <Search className="size-4 shrink-0 text-faint" aria-hidden />
            <input
              type="search"
              data-no-ring
              value={search.query}
              onChange={(e) => search.setQuery(e.target.value)}
              placeholder={search.placeholder}
              aria-label="Filter options"
              aria-controls={listboxId}
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-full w-full bg-transparent text-base text-ink placeholder:text-faint focus:outline-none"
            />
          </label>
        </div>
      )}
      <ul
        id={listboxId}
        role="listbox"
        aria-label={label}
        aria-multiselectable={multi || undefined}
        className="divide-y divide-line"
      >
        {options.length === 0 && (
          <li className="px-4 py-4 text-base text-faint" role="presentation">
            No matches.
          </li>
        )}
        {options.map((option) => {
          const selected = isSelected(option);
          return (
            <li
              key={option.value}
              role="option"
              aria-selected={selected}
              tabIndex={0}
              onClick={() => onPick(option)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onPick(option);
                }
              }}
              className={cn(sheetRowClass, "cursor-pointer justify-between py-2 text-ink")}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{option.label}</span>
                {option.hint && (
                  <span className="block truncate text-[calc(13px*var(--text-scale,1))] text-faint">
                    {option.hint}
                  </span>
                )}
              </span>
              {/* Count then check, in a fixed order, as in the popover. */}
              <span className="flex shrink-0 items-center gap-3">
                {option.count !== undefined && (
                  <span className="font-mono text-[calc(13px*var(--text-scale,1))] tabular-nums text-faint">
                    {option.count}
                  </span>
                )}
                <Check
                  className={cn("size-[18px] shrink-0 text-primary-dim", !selected && "invisible")}
                  aria-hidden
                />
              </span>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

/**
 * Scroll `list` just enough to show `el` (like block: "nearest"), touching no
 * other scroller. Element.scrollIntoView walks up and scrolls the page too.
 */
function scrollWithinList(list: HTMLElement, el: HTMLElement) {
  const top = el.offsetTop - list.offsetTop;
  const bottom = top + el.offsetHeight;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) {
    list.scrollTop = bottom - list.clientHeight;
  }
}
