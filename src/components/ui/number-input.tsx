"use client";

import { useState } from "react";
import { normalizeNumberText } from "@/lib/number-text";
import { cn } from "@/lib/utils";

/**
 * KaguOs numeric field — digits only while typing (one decimal separator,
 * comma accepted and normalized to a dot; a grouped "1,234.50" is read as
 * 1234.50), monospace, right-aligned, normalized to fixed decimals on blur.
 * Optional unit suffix.
 */
export function NumberInput({
  name,
  id,
  defaultValue = "",
  placeholder = "0",
  decimals = 2,
  suffix,
  className,
  onValueChange,
  onCommit,
  settle,
}: {
  name: string;
  id?: string;
  defaultValue?: string | number;
  placeholder?: string;
  decimals?: number;
  suffix?: string;
  className?: string;
  /** Notified with the cleaned string on every keystroke. FormData still works. */
  onValueChange?: (value: string) => void;
  /**
   * Notified on blur, AFTER normalisation — the value the user settled on.
   * Use this for save-on-blur; `onValueChange` fires mid-typing, where "1" is a
   * legitimate keystroke on the way to "12" and saving it would be wrong.
   */
  onCommit?: (value: string) => void;
  /**
   * Replaces the built-in blur normalisation, for a field whose value is read by
   * its own parser (AmountInput). Dots and commas then stay as typed until blur.
   */
  settle?: (typed: string) => string;
}) {
  const [value, setValue] = useState(String(defaultValue ?? ""));

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const next = settle
      ? event.target.value.replace(/[^0-9.,]/g, "")
      : normalizeNumberText(event.target.value);
    setValue(next);
    onValueChange?.(next);
  }

  function handleBlur() {
    if (!value.trim()) {
      onCommit?.("");
      return;
    }
    const parsed = Number(value);
    const settled = settle ? settle(value) : Number.isFinite(parsed) ? parsed.toFixed(decimals) : value;
    if (settled !== value) setValue(settled);
    onCommit?.(settled);
  }

  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        name={name}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={handleChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        className={cn(
          "h-9 w-full rounded-md border border-line bg-raised px-3 text-right font-mono text-sm tabular-nums text-ink touch:h-11 touch:text-base placeholder:text-muted",
          "transition-colors duration-150 hover:border-line-strong focus-visible:border-line-strong",
          suffix && "pr-12"
        )}
      />
      {suffix && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-xs text-faint"
        >
          {suffix}
        </span>
      )}
    </div>
  );
}
