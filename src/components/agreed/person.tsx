"use client";

import { haptic } from "@/lib/native-bridge";
import { cn } from "@/lib/utils";
import type { TeamPerson } from "@/lib/agreed/types";

const first = (name: string) => name.split(" ")[0];

export function PersonName({
  id,
  people,
  me,
  className,
}: {
  id: string | null;
  people: TeamPerson[];
  me?: string;
  className?: string;
}) {
  const p = people.find((x) => x.id === id);
  return (
    <span className={cn("font-medium", className)} style={{ color: p?.color }}>
      {p ? (p.id === me ? "You" : first(p.name)) : "Someone"}
    </span>
  );
}

/** The five names as one-tap chips. Five fit on a phone's row, so there is no
    menu to open while people are talking. */
export function PeopleChips({
  people,
  value,
  onToggle,
  label,
  disabled,
}: {
  people: TeamPerson[];
  value: string[];
  onToggle: (id: string) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {people.map((p) => {
        const on = value.includes(p.id);
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => {
              haptic("light");
              onToggle(p.id);
            }}
            className={chipClass(on)}
          >
            <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: p.color }} />
            {first(p.name)}
          </button>
        );
      })}
    </div>
  );
}

export function chipClass(on: boolean) {
  return cn(
    "chrome pressable inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[calc(13px*var(--text-scale,1))] transition-colors duration-150 touch:h-11 disabled:pointer-events-none disabled:opacity-50",
    on
      ? "border-line-strong bg-raised text-ink"
      : "border-line text-muted hover:border-line-strong hover:text-ink"
  );
}
