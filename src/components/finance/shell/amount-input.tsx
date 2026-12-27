"use client";

import { useState } from "react";
import { NumberInput } from "@/components/ui/number-input";
import { formatScaled, parseTypedAmount } from "@/lib/fin/money";

/** 123450 → "1234.50"; null → "". */
const toText = (minor: number | null | undefined) => (minor == null ? "" : formatScaled(BigInt(minor), 2));

/**
 * Money entry that yields INTEGER MINOR UNITS. The visible field is the house
 * NumberInput (digits and separators, right-aligned mono); the value a form
 * submits is a hidden input called `name` holding the minor-unit integer. Both
 * come from parseTypedAmount, so on blur the field shows exactly what will be
 * submitted ("17.000" becomes 17000.00). The visible field's own name is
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
        defaultValue={toText(defaultMinor)}
        settle={(text) => toText(parseTypedAmount(text))}
        onValueChange={(text) => {
          const next = parseTypedAmount(text);
          setMinor(next);
          onMinorChange?.(next);
        }}
        onCommit={(text) => onCommit?.(parseTypedAmount(text))}
      />
      <input type="hidden" name={name} value={minor === null ? "" : String(minor)} />
    </div>
  );
}
