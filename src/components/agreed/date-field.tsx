"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { haptic } from "@/lib/native-bridge";
import { dateChips } from "@/lib/agreed/logic";
import { chipClass } from "@/components/agreed/person";

/** One-tap dates, plus the calendar for anything else. */
export function DateField({
  value,
  onChange,
  today,
  label,
}: {
  value: string;
  onChange: (date: string) => void;
  today: string;
  label: string;
}) {
  const chips = dateChips(today);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          aria-pressed={value === c.date}
          onClick={() => {
            haptic("light");
            onChange(c.date);
          }}
          className={chipClass(value === c.date)}
        >
          {c.label}
        </button>
      ))}
      <DatePicker
        name="due"
        value={value}
        ariaLabel={label}
        onChange={(iso) => iso && onChange(iso)}
        className="w-44 touch:w-48"
      />
    </div>
  );
}
