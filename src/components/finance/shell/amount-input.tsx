"use client";

import { useState } from "react";
import { NumberInput } from "@/components/ui/number-input";
import { parseMajor } from "@/lib/fin/money";

/** "1234.50" → 123450; "" or garbage → null. Never throws into the UI. */
function toMinor(text: string): number | null {
  if (!text.trim()) return null;
  try {
    return parseMajor(text);
  } catch {
    return null;
  }
}

/**
 * Money entry that yields INTEGER MINOR UNITS. The visible field is the house
 * NumberInput (digits only, comma → dot, right-aligned mono); the value a form
 * submits is a hidden input called `name` holding the minor-unit integer
 * (parseMajor, never a float multiply). The visible field's own name is
 * `${name}_display` and should be ignored server-side.
 *
 * Controlled use: `onMinorChange` fires per keystroke with minor | null.
 */
export function AmountInput({
  name,
  id,
  currency,
  defaultMinor,
  placeholder,
  onMinorChange,
  onCommit,
  className,
}: {
  name: string;
  id?: string;
  currency?: string;
  /** Initial value in minor units. */
  defaultMinor?: number | null;
  placeholder?: string;
  onMinorChange?: (minor: number | null) => void;
  /** Fires on blur with the settled minor value. */
  onCommit?: (minor: number | null) => void;
  className?: string;
}) {
  const [minor, setMinor] = useState<number | null>(defaultMinor ?? null);
  return (
    <div className={className}>
      <NumberInput
        id={id}
        name={`${name}_display`}
        decimals={2}
        suffix={currency}
        placeholder={placeholder ?? "0.00"}
        defaultValue={
          defaultMinor === null || defaultMinor === undefined
            ? ""
            : (defaultMinor / 100).toFixed(2)
        }
        onValueChange={(text) => {
          const next = toMinor(text);
          setMinor(next);
          onMinorChange?.(next);
        }}
        onCommit={(text) => onCommit?.(toMinor(text))}
      />
      <input type="hidden" name={name} value={minor === null ? "" : String(minor)} />
    </div>
  );
}
