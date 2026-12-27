"use client";

import { useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Sheet, labelTextFor } from "@/components/ui/sheet";
import { haptic } from "@/lib/native-bridge";
import { usePopoverDismiss } from "@/lib/use-popover-dismiss";
import { usePopoverSide } from "@/lib/use-popover-side";
import { useIsTouch } from "@/lib/use-touch";
import { dayAfterKey, toISO } from "@/lib/calendar-keys";
import { buttonClasses, cn, formatDateIn } from "@/lib/utils";

/** The picker's own words. Every `(app)` form gets these and passes nothing. */
export type DatePickerLabels = {
  placeholder: string;
  clearDate: string;
  calendar: string;
  prevMonth: string;
  nextMonth: string;
  today: string;
  clear: string;
  /** Screen-reader close control of the phone sheet. Optional; "Close". */
  close?: string;
};

/** The app's own two-letter column heads, Monday-first. See `weekdays` below. */
const EN_WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const EN_LABELS: DatePickerLabels = {
  placeholder: "Pick a date…",
  clearDate: "Clear date",
  calendar: "Calendar",
  prevMonth: "Previous month",
  nextMonth: "Next month",
  today: "Today",
  clear: "Clear",
};

function focusCell(grid: HTMLElement | null, iso: string) {
  grid?.querySelector<HTMLElement>(`[data-day="${iso}"]`)?.focus({ preventScroll: true });
}

function todayISO() {
  const now = new Date();
  return toISO(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * KaguOs custom calendar date picker (Monday-first). Carries an ISO date
 * through a hidden input so plain FormData forms work.
 *
 * Shared with seventeen `(app)` forms that are English-only and never read a
 * locale cookie, so `locale` and `labels` are both optional and default to
 * exactly the English this shipped with.
 *
 * On touch the calendar opens in a bottom Sheet (44px day cells and month
 * arrows, Clear / Today at the bottom) instead of the popover, which ran off
 * the screen whenever the field sat on the right.
 *
 * Keyboard: the grid is one tab stop. Arrows move by day and week, Home / End
 * to the ends of the week, Page Up / Page Down by month.
 */
export function DatePicker({
  name,
  id,
  value: controlledValue,
  defaultValue = "",
  placeholder,
  ariaLabel,
  onChange,
  disabled = false,
  className,
  locale = "en",
  labels = EN_LABELS,
}: {
  name: string;
  id?: string;
  /**
   * Makes the field controlled: the date shown is this one, and the parent is
   * responsible for pushing the next one back through `onChange`. Leave it off
   * for the ordinary form case, where the field owns its own value.
   *
   * The escape hatch a range picker needs — picking a "This month" preset has
   * to move BOTH ends of the range at once, which an uncontrolled field would
   * quietly ignore.
   */
  value?: string;
  defaultValue?: string;
  /** Overrides `labels.placeholder` where a form wants its own wording ("No deadline"). */
  placeholder?: string;
  /** Names the field when the trigger has no associated <label>. */
  ariaLabel?: string;
  /** Notified with the ISO date ("" when cleared); FormData still works as before. */
  onChange?: (iso: string) => void;
  disabled?: boolean;
  className?: string;
  locale?: "en" | "ar";
  labels?: DatePickerLabels;
}) {
  const [uncontrolled, setRawValue] = useState(defaultValue);
  const value = controlledValue ?? uncontrolled;
  function setValue(iso: string) {
    setRawValue(iso);
    onChange?.(iso);
  }
  const [open, setOpen] = useState(false);
  const initial = value || todayISO();
  const [viewYear, setViewYear] = useState(() => Number(initial.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(initial.slice(5, 7)) - 1);
  // The day that holds the grid's one tab stop.
  const [focusDay, setFocusDay] = useState(initial);
  const valueId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const touch = useIsTouch();
  const [sheetTitle, setSheetTitle] = useState<string>();
  // The calendar is ~320px tall; flip it above the field when the field sits
  // too close to the bottom of the window.
  const side = usePopoverSide(rootRef, open && !touch, 320);

  // Month and weekday names come from Intl, not from the dictionary, so the
  // calendar header can never disagree with the date `formatDateIn` writes
  // back into the trigger — both read the same locale data.
  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, m) =>
        new Intl.DateTimeFormat(locale, { month: "long" }).format(new Date(2021, m, 1))
      ),
    [locale]
  );
  // 2021-03-01 was a Monday, so probing seven days from it matches the
  // Monday-first grid below.
  //
  // The English header is NOT derived. Intl's `short` for en is "Mon Tue Wed",
  // and swapping the app's own two-letter set for it would widen the column
  // heads in all seventeen `(app)` forms — a visible change to a shell that is
  // supposed to be untouched by any of this.
  //
  // Arabic takes `narrow` rather than `short` for the same reason in the other
  // direction: `short` returns the full names (الاثنين، الثلاثاء), which are
  // four to seven characters and burst a seven-column grid sized for two.
  const weekdays = useMemo(
    () =>
      locale === "en"
        ? EN_WEEKDAYS
        : Array.from({ length: 7 }, (_, i) =>
            new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(
              new Date(2021, 2, 1 + i)
            )
          ),
    [locale]
  );

  // The full spoken date for each day cell ("Monday, December 28, 2026").
  const fullDate = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "full" }), [locale]);

  usePopoverDismiss(open && !touch, rootRef, triggerRef, () => setOpen(false));

  function openCalendar() {
    // Re-read on every open, which is all a controlled value needs: the
    // outside-pointerdown handler above (or the sheet's backdrop) closes the
    // calendar the moment focus leaves this field, so nothing can move
    // `value` while the grid is up.
    const base = value || todayISO();
    setViewYear(Number(base.slice(0, 4)));
    setViewMonth(Number(base.slice(5, 7)) - 1);
    setSheetTitle(ariaLabel ?? labelTextFor(id) ?? labels.calendar);
    // Mounted now, so focus can move onto the selected day (or today). The
    // sheet takes focus itself.
    flushSync(() => {
      setFocusDay(base);
      setOpen((v) => !v);
    });
    if (!touch) focusCell(gridRef.current, base);
  }

  function pick(iso: string) {
    if (touch) haptic("light");
    else triggerRef.current?.focus({ preventScroll: true });
    setValue(iso);
    setOpen(false);
  }

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  // Monday-first offset of the 1st, then a 6-week grid.
  const firstOffset = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;
  const cells: { iso: string; day: number; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const date = new Date(viewYear, viewMonth, 1 - firstOffset + i);
    cells.push({
      iso: toISO(date.getFullYear(), date.getMonth(), date.getDate()),
      day: date.getDate(),
      inMonth: date.getMonth() === viewMonth,
    });
  }
  const today = todayISO();
  // Paging with the arrows can leave focusDay in another month: the first of
  // the month shown takes the tab stop then.
  const tabStop = cells.some((c) => c.iso === focusDay)
    ? focusDay
    : toISO(viewYear, viewMonth, 1);

  function onGridKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const from = (event.target as HTMLElement).dataset.day;
    if (!from) return;
    // The Enter that opened the calendar is still held down: its repeats must
    // not pick the day that just got focus.
    if (event.key === "Enter" && event.repeat) event.preventDefault();
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const next = dayAfterKey(from, event.key, rtl);
    if (!next) return;
    event.preventDefault();
    flushSync(() => {
      setFocusDay(next);
      setViewYear(Number(next.slice(0, 4)));
      setViewMonth(Number(next.slice(5, 7)) - 1);
    });
    focusCell(event.currentTarget, next);
  }

  /** What every day button carries, in the popover and in the sheet. */
  function dayProps(cell: (typeof cells)[number]) {
    return {
      type: "button" as const,
      "data-day": cell.iso,
      tabIndex: cell.iso === tabStop ? 0 : -1,
      onClick: () => pick(cell.iso),
      "aria-label": fullDate.format(new Date(`${cell.iso}T00:00`)),
      "aria-pressed": cell.iso === value,
      "aria-current": cell.iso === today ? ("date" as const) : undefined,
    };
  }

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <input type="hidden" name={name} value={value} />
      {/* The trigger and the clear control are SIBLINGS: a button can't hold
          another interactive control. The clear button sits over a spacer the
          trigger reserves, so on desktop it lands exactly where the old nested
          one did (33px = 1px border + 12px padding + 16px icon + 4px gap). On
          touch it becomes a 44px square at the end of the field. */}
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          id={id}
          disabled={disabled}
          onClick={openCalendar}
          aria-label={ariaLabel}
          // A label or ariaLabel replaces the button's text as its name, so the
          // chosen date has to be read out separately.
          aria-describedby={id || ariaLabel ? valueId : undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-line bg-raised px-3 text-start text-sm transition-colors duration-150 hover:border-line-strong",
            "chrome touch:h-11 touch:active:border-line-strong disabled:pointer-events-none disabled:opacity-50",
            value ? "text-ink touch:pe-11" : "text-muted"
          )}
        >
          <span id={valueId} className="truncate">
            {value ? formatDateIn(locale, value) : (placeholder ?? labels.placeholder)}
          </span>
          <span className="flex items-center gap-1">
            {value && <span className="size-[18px] shrink-0 touch:hidden" aria-hidden />}
            <CalendarDays className="size-4 shrink-0 text-faint" aria-hidden />
          </span>
        </button>
        {value && !disabled && (
          <button
            type="button"
            aria-label={labels.clearDate}
            onClick={() => {
              // This button unmounts with the value.
              triggerRef.current?.focus({ preventScroll: true });
              setValue("");
            }}
            className={cn(
              "absolute end-[33px] top-1/2 -translate-y-1/2 rounded p-0.5 text-faint transition-colors duration-150 hover:text-ink",
              "chrome touch:end-0 touch:top-0 touch:grid touch:size-11 touch:translate-y-0 touch:place-items-center touch:p-0 touch:active:text-ink"
            )}
          >
            <X className="size-3.5 touch:size-4" aria-hidden />
          </button>
        )}
      </div>

      <Sheet
        open={touch && open}
        onClose={() => setOpen(false)}
        title={sheetTitle}
        closeLabel={labels.close}
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setValue("");
                setOpen(false);
              }}
              className={buttonClasses("outline", "md", "flex-1 text-base")}
            >
              {labels.clear}
            </button>
            <button
              type="button"
              onClick={() => pick(today)}
              className={buttonClasses("outline", "md", "flex-1 text-base text-primary-dim")}
            >
              {labels.today}
            </button>
          </div>
        }
      >
        {/* Same grid as the popover, at finger size: 44px arrows, 44px-tall
            day cells as wide as the column allows. */}
        <div className="mb-1 flex items-center justify-between">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label={labels.prevMonth}
            className="chrome pressable grid size-11 place-items-center rounded-lg text-muted active:bg-surface"
          >
            <ChevronLeft className="size-5 rtl:rotate-180" aria-hidden />
          </button>
          <p className="chrome text-base font-medium text-ink" aria-live="polite">
            {months[viewMonth]} {viewYear}
          </p>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label={labels.nextMonth}
            className="chrome pressable grid size-11 place-items-center rounded-lg text-muted active:bg-surface"
          >
            <ChevronRight className="size-5 rtl:rotate-180" aria-hidden />
          </button>
        </div>
        <div
          className="chrome grid grid-cols-7 gap-y-1 text-center"
          onKeyDown={onGridKeyDown}
        >
          {weekdays.map((day, index) => (
            <span key={index} className="py-1.5 text-xs font-medium text-faint">
              {day}
            </span>
          ))}
          {/* Built on touch only: every desktop field would pay for 42 hidden
              days on each render otherwise. */}
          {touch && cells.map((cell) => {
            const isSelected = cell.iso === value;
            const isToday = cell.iso === today;
            return (
              <button
                key={cell.iso}
                {...dayProps(cell)}
                className={cn(
                  "pressable mx-auto flex h-11 w-full max-w-14 items-center justify-center rounded-lg text-base tabular-nums",
                  isSelected
                    ? "bg-primary font-medium text-primary-ink"
                    : cn(
                        cell.inMonth ? "text-ink" : "text-faint/60",
                        "active:bg-surface",
                        isToday && "border border-primary/40"
                      )
                )}
              >
                {cell.day}
              </button>
            );
          })}
        </div>
      </Sheet>

      {open && !touch && (
        <div
          role="dialog"
          aria-label={labels.calendar}
          className={cn(
            "absolute z-10 w-[min(16rem,calc(100vw-2rem))] animate-pop-in rounded-md border border-line bg-raised/90 p-3 shadow-lg shadow-black/40 backdrop-blur-md",
            side === "top"
              ? "bottom-full mb-1 origin-bottom"
              : "top-full mt-1 origin-top"
          )}
        >
          {/* Under dir="rtl" the row reverses, so the two buttons swap sides
              while their glyphs would keep pointing the old way — hence
              `rtl:rotate-180` on both chevrons. */}
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label={labels.prevMonth}
              className="rounded-md p-1 text-muted transition-colors duration-150 hover:bg-surface hover:text-ink"
            >
              <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
            </button>
            <p className="text-sm font-medium text-ink" aria-live="polite">
              {months[viewMonth]} {viewYear}
            </p>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label={labels.nextMonth}
              className="rounded-md p-1 text-muted transition-colors duration-150 hover:bg-surface hover:text-ink"
            >
              <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />
            </button>
          </div>

          <div
            ref={gridRef}
            className="grid grid-cols-7 gap-y-0.5 text-center"
            onKeyDown={onGridKeyDown}
          >
            {weekdays.map((day, index) => (
              // Keyed by index, not by the string: the column is identified by
              // its position in the week, and a translated abbreviation is not
              // guaranteed to be unique across every locale.
              <span
                key={index}
                className="py-1 text-[calc(11px*var(--text-scale,1))] font-medium text-faint"
              >
                {day}
              </span>
            ))}
            {cells.map((cell) => {
              const isSelected = cell.iso === value;
              const isToday = cell.iso === today;
              return (
                <button
                  key={cell.iso}
                  {...dayProps(cell)}
                  className={cn(
                    "mx-auto flex size-7 items-center justify-center rounded-md text-[calc(13px*var(--text-scale,1))] transition-colors duration-150",
                    isSelected
                      ? "bg-primary font-medium text-primary-ink"
                      : cn(
                          cell.inMonth ? "text-ink" : "text-faint/60",
                          "hover:bg-surface",
                          isToday && "border border-primary/40"
                        )
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
            <button
              type="button"
              onClick={() => pick(today)}
              className="rounded-md px-2 py-1 text-[calc(13px*var(--text-scale,1))] text-primary-dim transition-colors duration-150 hover:bg-surface"
            >
              {labels.today}
            </button>
            <button
              type="button"
              onClick={() => setValue("")}
              className="rounded-md px-2 py-1 text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:bg-surface hover:text-ink"
            >
              {labels.clear}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
