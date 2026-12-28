"use client";

import { useScrollFade } from "@/lib/use-scroll-fade";
import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkPending } from "@/components/shell/route-progress";
import { haptic } from "@/lib/native-bridge";
import { accentVar } from "@/lib/section-accent";
import { KINDS, accentOf, byDay, shiftMonth, type CalendarEntry, type CalendarKind } from "@/lib/calendar/logic";
import { buttonClasses, cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** How many entries a desktop cell names before it says "2 more". */
const FIT = 3;

const long = (d: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${d}T00:00:00Z`)
  );
const monthName = (m: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${m}-01T00:00:00Z`)
  );

/**
 * A month and the day you picked in it. Desktop cells name their entries; a
 * phone's cells are too narrow for words, so they carry dots and the day's list
 * below does the talking.
 */
export function CalendarView({
  month,
  days,
  entries,
  today,
}: {
  month: string;
  days: string[];
  entries: CalendarEntry[];
  today: string;
}) {
  const [day, setDay] = useState(today.startsWith(month) ? today : `${month}-01`);
  const [off, setOff] = useState<ReadonlySet<CalendarKind>>(new Set());
  const [onlyMine, setOnlyMine] = useState(false);
  const chipsRef = useScrollFade<HTMLDivElement>(null);

  const present = KINDS.filter((k) => entries.some((e) => e.kind === k.key));
  const shown = entries.filter((e) => !off.has(e.kind) && (!onlyMine || e.mine));
  const map = byDay(shown);
  const list = map.get(day) ?? [];

  const chip = (on: boolean) =>
    cn(
      "chrome pressable inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[calc(13px*var(--text-scale,1))] transition-colors duration-150 touch:h-11",
      on ? "border-line-strong bg-raised text-ink" : "border-line text-faint hover:text-ink"
    );

  return (
    <div>
      <div className="mb-4 flex items-center gap-1">
        <h2 aria-live="polite" className="me-auto text-[calc(18px*var(--text-scale,1))] font-semibold text-ink">
          {monthName(month)}
        </h2>
        <Link href={`/calendar?m=${shiftMonth(month, -1)}`} scroll={false} aria-label="Previous month" className={buttonClasses("ghost", "sm", "size-8 px-0 touch:size-11")}>
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
        <Link href="/calendar" scroll={false} onClick={() => today.startsWith(month) && setDay(today)} className={buttonClasses("outline", "sm", "touch:h-11")}>
          Today
          <LinkPending />
        </Link>
        <Link href={`/calendar?m=${shiftMonth(month, 1)}`} scroll={false} aria-label="Next month" className={buttonClasses("ghost", "sm", "size-8 px-0 touch:size-11")}>
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>

      {present.length > 0 && (
        <div ref={chipsRef} role="group" aria-label="Show" className="scrollbar-none mb-4 flex gap-1.5 overflow-x-auto max-md:-mx-4 max-md:px-4 max-md:data-[overflow]:[mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1.5rem),transparent)] md:flex-wrap">
          <button type="button" aria-pressed={onlyMine} onClick={() => setOnlyMine(!onlyMine)} className={chip(onlyMine)}>
            Only mine
          </button>
          {present.map((k) => {
            const on = !off.has(k.key);
            return (
              <button
                key={k.key}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const next = new Set(off);
                  if (on) next.add(k.key);
                  else next.delete(k.key);
                  setOff(next);
                }}
                className={chip(on)}
              >
                <Dot kind={k.key} faded={!on} />
                {k.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div aria-hidden className="grid grid-cols-7 border-b border-line">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-2 text-center text-[calc(12px*var(--text-scale,1))] text-faint">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d, i) => {
              const all = map.get(d) ?? [];
              const inMonth = d.startsWith(month);
              const picked = d === day;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={picked}
                  aria-current={d === today ? "date" : undefined}
                  aria-label={`${long(d)}, ${all.length === 0 ? "nothing" : `${all.length} thing${all.length === 1 ? "" : "s"}`}`}
                  onClick={() => {
                    haptic("light");
                    setDay(d);
                  }}
                  className={cn(
                    "chrome flex min-h-14 min-w-0 flex-col items-center gap-1 border-line p-1.5 text-start transition-colors duration-150 hover:bg-raised md:min-h-28 md:items-stretch",
                    i % 7 !== 0 && "border-s",
                    i >= 7 && "border-t",
                    picked && "bg-raised"
                  )}
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full font-mono text-[calc(12px*var(--text-scale,1))] tabular-nums",
                      d === today ? "bg-ink font-medium text-bg" : inMonth ? "text-ink" : "text-faint"
                    )}
                  >
                    {Number(d.slice(8))}
                  </span>
                  <span className="flex h-1.5 gap-0.5 md:hidden">
                    {all.slice(0, 4).map((e) => (
                      <Dot key={e.key} kind={e.kind} faded={e.done} small />
                    ))}
                  </span>
                  <span className="hidden min-w-0 space-y-0.5 md:block">
                    {all.slice(0, all.length > FIT ? FIT - 1 : FIT).map((e) => (
                      <span key={e.key} className="flex min-w-0 items-center gap-1.5">
                        <Dot kind={e.kind} faded={e.done} small />
                        <span
                          className={cn(
                            "truncate text-[calc(12px*var(--text-scale,1))]",
                            e.done ? "text-faint line-through" : inMonth ? "text-muted" : "text-faint"
                          )}
                        >
                          {e.title}
                        </span>
                      </span>
                    ))}
                    {all.length > FIT && (
                      <span className="block text-[calc(12px*var(--text-scale,1))] text-faint">
                        {all.length - FIT + 1} more
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <section aria-labelledby="day-title" className="min-w-0 max-lg:mt-6">
          <h3 id="day-title" className="mb-2 text-[calc(15px*var(--text-scale,1))] font-semibold text-ink">
            {long(day)}
          </h3>
          {list.length === 0 ? (
            <EmptyState icon={CalendarDays} title="Nothing on this day" />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {list.map((e) => (
                <li key={e.key}>
                  <Link
                    href={e.href}
                    className="chrome pressable-row flex min-h-11 items-start gap-2.5 px-3 py-2.5 transition-colors duration-150 hover:bg-raised"
                  >
                    <span className="flex h-5 items-center">
                      <Dot kind={e.kind} faded={e.done} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block break-words text-[calc(14px*var(--text-scale,1))] leading-5",
                          e.done ? "text-faint line-through" : "text-ink"
                        )}
                      >
                        {e.title}
                      </span>
                      <span className="block text-[calc(12px*var(--text-scale,1))] text-faint">
                        {[SINGULAR[e.kind], e.detail, e.done && "done"].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <LinkPending />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

const SINGULAR: Record<CalendarKind, string> = {
  todo: "To-do",
  goal: "Goal",
  meeting: "Meeting",
  task: "Debug task",
  project: "Project",
  phase: "Client phase",
  sprint: "Sprint",
  reminder: "Reminder",
  money: "Money",
  contract: "Contract",
};

function Dot({ kind, faded, small }: { kind: CalendarKind; faded?: boolean; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("shrink-0 rounded-full", small ? "size-1.5" : "size-2", faded && "opacity-35")}
      style={{ backgroundColor: accentVar(accentOf[kind]) }}
    />
  );
}
