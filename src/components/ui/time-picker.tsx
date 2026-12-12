"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, X } from "lucide-react";
import { Sheet, labelTextFor } from "@/components/ui/sheet";
import { haptic } from "@/lib/native-bridge";
import { usePopoverSide } from "@/lib/use-popover-side";
import { useIsTouch } from "@/lib/use-touch";
import { buttonClasses, cn } from "@/lib/utils";

/** "HH:MM" (24h) → true when it's a valid wall-clock time. */
function isValidHHMM(v: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
// 5-minute granularity — enough for "back at 3:15", short enough to scan.
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

/**
 * Centre the selected row of a column by setting the column's own scrollTop.
 * Not scrollIntoView: that walks up and scrolls the page as well, which made
 * the whole screen jump every time the picker opened.
 */
function centreSelected(list: HTMLElement | null) {
  const el = list?.querySelector<HTMLElement>('[data-selected="true"]');
  if (!list || !el) return;
  const top = el.offsetTop - list.offsetTop;
  list.scrollTop = top - (list.clientHeight - el.offsetHeight) / 2;
}

/**
 * KaguOs custom time picker — button + pop-in popover with hour and minute
 * columns, matching the Dropdown/DatePicker family. No native <input type=time>
 * (Parsa rule: every control is custom + typed). Value is "HH:MM" (24h) or "".
 *
 * On touch the two columns open in a bottom Sheet with 44px rows and a Done
 * button; picking an hour or minute keeps the sheet open, like the popover.
 */
export function TimePicker({
  value,
  onChange,
  id,
  placeholder = "Set time…",
  ariaLabel = "Pick a time",
  className,
  clearable = true,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  clearable?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sheetTitle, setSheetTitle] = useState(ariaLabel);
  const touch = useIsTouch();
  const rootRef = useRef<HTMLDivElement>(null);
  const hourColRef = useRef<HTMLUListElement>(null);
  const minuteColRef = useRef<HTMLUListElement>(null);
  // The popover is ~200px; open it upward when the field is near the bottom
  // of the window, like the rest of the family.
  const side = usePopoverSide(rootRef, open && !touch, 210);

  const [hh, mm] = useMemo(() => {
    if (isValidHHMM(value)) return value.split(":");
    return ["", ""];
  }, [value]);

  // Popover dismissal only. The sheet has its own and portals out of rootRef.
  useEffect(() => {
    if (!open || touch) return;
    function onDown(e: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, touch]);

  // Bring the current hour/minute to the middle of each column on open,
  // scrolling the columns only.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      centreSelected(hourColRef.current);
      centreSelected(minuteColRef.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, touch]);

  function toggle() {
    if (!open) setSheetTitle(labelTextFor(id) ?? ariaLabel);
    setOpen((v) => !v);
  }

  // Pick an hour or minute; fill the other half with a sane default (00) so a
  // single tap always yields a complete, valid time.
  function pickHour(h: string) {
    if (touch) haptic("light");
    onChange(`${h}:${mm || "00"}`);
  }
  function pickMinute(m: string) {
    if (touch) haptic("light");
    onChange(`${hh || "00"}:${m}`);
  }

  const showClear = clearable && Boolean(value);

  /** One column of options; `big` is the finger-sized sheet variant. */
  function column(
    ref: React.RefObject<HTMLUListElement | null>,
    label: string,
    items: string[],
    selected: string,
    pick: (v: string) => void,
    big: boolean
  ) {
    return (
      <ul
        ref={ref}
        aria-label={label}
        className={cn(
          "scrollbar-none overflow-y-auto",
          // The sheet's columns fade at both ends: they read as wheels
          // that continue, not as boxes that stop.
          big
            ? "h-[min(16.5rem,40dvh)] overscroll-contain [mask-image:linear-gradient(transparent,black_14%,black_86%,transparent)]"
            : "max-h-48 w-14"
        )}
      >
        {items.map((v) => {
          const sel = v === selected;
          return (
            <li key={v} data-selected={sel}>
              <button
                type="button"
                onClick={() => pick(v)}
                aria-pressed={sel}
                className={cn(
                  "w-full text-center tabular-nums transition-colors duration-150",
                  big
                    ? "chrome pressable h-11 rounded-lg text-base"
                    : "rounded px-2 py-1.5 text-sm",
                  sel
                    ? "bg-primary/15 font-medium text-ink"
                    : big
                      ? "text-muted active:bg-surface"
                      : "text-muted hover:bg-surface hover:text-ink"
                )}
              >
                {v}
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      {/* Trigger and clear are SIBLINGS (a button can't hold another
          interactive control). The clear button sits over a spacer the trigger
          reserves, so on desktop it is where the old nested one was; on touch
          it is a 44px square at the end of the field. */}
      <div className="relative">
        <button
          type="button"
          id={id}
          disabled={disabled}
          onClick={toggle}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={ariaLabel}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-line bg-raised px-3 text-left text-sm transition-colors duration-150",
            "hover:border-line-strong disabled:pointer-events-none disabled:opacity-50",
            "chrome touch:h-11 touch:active:border-line-strong",
            value ? "text-ink" : "text-muted",
            showClear && "touch:pe-11"
          )}
        >
          <span className="flex items-center gap-2">
            <Clock className="size-3.5 shrink-0 text-faint" aria-hidden />
            <span className="truncate tabular-nums">{value || placeholder}</span>
          </span>
          {showClear && <span className="size-3.5 shrink-0 touch:hidden" aria-hidden />}
        </button>
        {showClear && !disabled && (
          <button
            type="button"
            aria-label="Clear time"
            onClick={() => onChange("")}
            className={cn(
              "absolute end-[13px] top-1/2 -translate-y-1/2 text-faint transition-colors duration-150 hover:text-ink",
              "chrome touch:end-0 touch:top-0 touch:grid touch:size-11 touch:translate-y-0 touch:place-items-center touch:active:text-ink"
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
        footer={
          <div className="flex gap-2">
            {clearable && (
              <button
                type="button"
                disabled={!value}
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className={buttonClasses("outline", "md", "flex-1 text-base")}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={buttonClasses("primary", "md", "flex-1 text-base")}
            >
              Done
            </button>
          </div>
        }
      >
        <div className="chrome grid grid-cols-[1fr_auto_1fr] gap-3">
          <div>
            <p className="pb-1.5 text-center text-xs font-medium text-faint">Hour</p>
            {column(hourColRef, "Hour", HOURS, hh, pickHour, true)}
          </div>
          <span className="self-stretch border-s border-line" aria-hidden />
          <div>
            <p className="pb-1.5 text-center text-xs font-medium text-faint">Minute</p>
            {column(minuteColRef, "Minute", MINUTES, mm, pickMinute, true)}
          </div>
        </div>
      </Sheet>

      {open && !touch && (
        <div
          role="dialog"
          aria-label={ariaLabel}
          className={cn(
            "absolute z-20 flex animate-pop-in gap-1 overflow-hidden rounded-md border border-line bg-raised/90 p-1 shadow-lg shadow-black/40 backdrop-blur-md",
            side === "top" ? "bottom-full mb-1 origin-bottom" : "top-full mt-1 origin-top"
          )}
        >
          {column(hourColRef, "Hour", HOURS, hh, pickHour, false)}
          <span className="self-stretch border-l border-line" aria-hidden />
          {column(minuteColRef, "Minute", MINUTES, mm, pickMinute, false)}
        </div>
      )}
    </div>
  );
}
