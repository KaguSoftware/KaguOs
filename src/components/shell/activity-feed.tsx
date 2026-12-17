"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import {
  Bug,
  CalendarDays,
  FolderKanban,
  Lightbulb,
  Megaphone,
  Receipt,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import type { ActivityItem, ActivityKind } from "@/lib/data/activity";
import type { MembersMap } from "@/lib/types";
import { cn, formatRelative } from "@/lib/utils";
import { accentMix, accentVar, type AccentKey } from "@/lib/section-accent";

/**
 * `accent` is the section each kind CAME FROM, so a mixed feed can be scanned
 * by colour: orange rows are Debug, blue is Management, pink is Marketing.
 * Two kinds share Work because two kinds of thing live there.
 *
 * The colour lands on the icon glyph only — the chip keeps its neutral border
 * and the text stays --ink. Nine hues filling nine chips in one dense list is
 * the point at which a system starts looking like confetti.
 */
const KIND: Record<
  ActivityKind,
  { icon: LucideIcon; verb: string; label: string; accent: AccentKey }
> = {
  debug_task: { icon: Bug, verb: "posted a task", label: "Tasks", accent: "debug" },
  idea: { icon: Lightbulb, verb: "posted an idea", label: "Ideas", accent: "work" },
  project: { icon: FolderKanban, verb: "started a project", label: "Projects", accent: "work" },
  transaction: { icon: Receipt, verb: "logged", label: "Money", accent: "management" },
  creative: { icon: Megaphone, verb: "added a video", label: "Videos", accent: "marketing" },
  meeting: { icon: CalendarDays, verb: "recorded a meeting", label: "Meetings", accent: "comms" },
  contact: { icon: UserPlus, verb: "added a contact", label: "Contacts", accent: "comms" },
};

/** How many rows show before "Show more". */
const PAGE = 12;

export function ActivityFeed({
  items,
  members,
}: {
  items: ActivityItem[];
  members: MembersMap;
}) {
  // Filter by kind, and reveal in pages. Both are client-side over rows the
  // server already sent: with 8 people the feed is otherwise dominated by
  // whichever section had a busy week, and there was no way to say "just show
  // me the money" or to look further back than the first handful.
  const [kind, setKind] = useState<ActivityKind | null>(null);
  const [shown, setShown] = useState(PAGE);

  // Only offer filters for kinds actually present — a "Money" chip that always
  // yields nothing is worse than no chip.
  const kinds = useMemo(() => {
    const present = new Set<ActivityKind>();
    for (const i of items) present.add(i.kind);
    return (Object.keys(KIND) as ActivityKind[]).filter((k) => present.has(k));
  }, [items]);

  const filtered = useMemo(
    () => (kind ? items.filter((i) => i.kind === kind) : items),
    [items, kind]
  );
  const visible = filtered.slice(0, shown);

  function pick(next: ActivityKind | null) {
    setKind(next);
    setShown(PAGE); // a new filter starts from the top
  }

  return (
    <section className="rounded-lg border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 className="text-[calc(18px*var(--text-scale,1))] font-semibold tracking-tight">Recent activity</h2>
        {kinds.length > 1 && (
          <div className="flex gap-1 max-md:-mx-4 max-md:w-[calc(100%+2rem)] max-md:overflow-x-auto max-md:px-4 max-md:scrollbar-none md:flex-wrap" role="group" aria-label="Filter activity">
            <FilterChip on={kind === null} onClick={() => pick(null)}>
              All
            </FilterChip>
            {kinds.map((k) => (
              <FilterChip
                key={k}
                on={kind === k}
                onClick={() => pick(k)}
                accent={KIND[k].accent}
              >
                {KIND[k].label}
              </FilterChip>
            ))}
          </div>
        )}
      </header>

      {visible.length === 0 ? (
        <p className="mx-auto max-w-[44ch] px-4 py-6 text-center text-pretty text-[calc(13px*var(--text-scale,1))] text-faint">
          {kind
            ? "Nothing of that kind yet."
            : "Nothing yet. As the team claims tasks, posts ideas, and logs work, it shows up here."}
        </p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {visible.map((item) => {
              const meta = KIND[item.kind];
              const Icon = meta.icon;
              const actor = item.actorId ? members[item.actorId] : null;
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="pressable flex items-start gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-raised/60 touch:min-h-11"
                  >
                    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-line">
                      <Icon
                        className="size-3.5"
                        style={{ color: accentVar(meta.accent) }}
                        aria-hidden
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[calc(13px*var(--text-scale,1))] text-ink touch:line-clamp-2 touch:whitespace-normal touch:break-words">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-faint">
                        {actor ? (
                          <span style={{ color: actor.color }}>{actor.name}</span>
                        ) : (
                          "Someone"
                        )}{" "}
                        {meta.verb} · {formatRelative(item.at)}
                      </span>
                    </span>
                    <LinkPending />
                  </Link>
                </li>
              );
            })}
          </ul>
          {filtered.length > visible.length && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="pressable chrome w-full border-t border-line px-4 py-2 touch:min-h-11 text-[calc(13px*var(--text-scale,1))] text-muted tabular-nums transition-colors duration-150 hover:bg-raised/60 hover:text-ink"
            >
              Show more ({filtered.length - visible.length} older)
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** `accent` is absent on "All", which filters nothing and so belongs to no
    section — it stays on the neutral selected fill. */
function FilterChip({
  on,
  onClick,
  accent,
  children,
}: {
  on: boolean;
  onClick: () => void;
  accent?: AccentKey;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      style={on && accent ? { backgroundColor: accentMix(accent, 16) } : undefined}
      className={cn(
        "pressable chrome rounded-md px-2 py-0.5 text-[calc(11px*var(--text-scale,1))] transition-colors duration-150 touch:min-h-11 touch:px-3 touch:text-xs",
        on
          ? cn("text-ink", !accent && "bg-raised")
          : "text-faint hover:bg-raised/60 hover:text-muted"
      )}
    >
      {children}
    </button>
  );
}
