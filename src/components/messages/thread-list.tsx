"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { usePathname } from "next/navigation";
import { Users } from "lucide-react";
import { GROUP_HINT, GROUP_LABEL, GROUP_THREAD } from "@/lib/messages-shared";
import { useLivePresence, type LiveState } from "@/lib/use-live-presence";
import { cn, formatRelative } from "@/lib/utils";
import type { PresencePerson } from "@/lib/types";
import { accentMix, accentVar } from "@/lib/section-accent";

/** Same vocabulary as the sidebar presence panel. */
const DOT: Record<LiveState, string> = {
  online: "bg-primary",
  away: "bg-amber",
  offline: "bg-line-strong",
};

export type ThreadSummary = {
  /** Last line either direction, already reduced to a preview string. */
  preview: string;
  at: string;
  unread: number;
};

/**
 * The persistent list of conversations.
 *
 * Lives in `messages/layout.tsx`, not in a page: a layout is rendered by the
 * PARENT segment's router slot, so it survives navigation between
 * `/messages/<a>` and `/messages/<b>` (only the `[userId]` segment is re-keyed).
 * That is what makes switching threads instant and stops the route-change fade
 * and the loading skeleton from replaying over the whole surface.
 *
 * ORDERING. The old inbox sorted by last-message time alone, so five unread from
 * three days ago sat below someone you messaged two minutes ago who owed you
 * nothing — which is the opposite of PRODUCT.md's first principle. Unread now
 * sorts first, and unread rows carry real typographic weight instead of
 * differing only by a pill in a ragged right-hand column. People you have never
 * messaged are separated out under their own heading rather than being
 * distinguishable from a quiet conversation only by reading the sub-line.
 */
export function ThreadList({
  people,
  threads,
  group,
  meId,
}: {
  people: PresencePerson[];
  /** partnerId → summary. Absent = never messaged. */
  threads: Record<string, ThreadSummary>;
  group: ThreadSummary | null;
  meId: string;
}) {
  const pathname = usePathname();
  const live = useLivePresence(meId);
  // Server-rendered relative labels are frozen at render time; the sidebar
  // presence panel ticks for the same reason.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(t);
  }, []);

  const { talking, fresh } = useMemo(() => {
    const withThread = people.filter((p) => threads[p.id]);
    const without = people.filter((p) => !threads[p.id]);
    withThread.sort((a, b) => {
      const ta = threads[a.id]!;
      const tb = threads[b.id]!;
      // Unread first — that is the whole question the list answers.
      if ((tb.unread > 0 ? 1 : 0) !== (ta.unread > 0 ? 1 : 0))
        return (tb.unread > 0 ? 1 : 0) - (ta.unread > 0 ? 1 : 0);
      return tb.at.localeCompare(ta.at) || a.name.localeCompare(b.name);
    });
    without.sort((a, b) => a.name.localeCompare(b.name));
    return { talking: withThread, fresh: without };
  }, [people, threads]);

  const groupActive = pathname === `/messages/${GROUP_THREAD}`;

  return (
    <nav
      aria-label="Conversations"
      // relative: contains the rows' absolute sr-only spans (see thread.tsx).
      // Phone: 8px here + the rows' own 8px = the app's one 16px gutter.
      className="relative flex h-full min-h-0 flex-col overflow-y-auto px-2 pb-6 max-md:pt-2 md:px-4"
    >
      {/* The pane's own display title — Messages is full-bleed and has no
          PageHeader, so this is where the section announces itself. An h2:
          the open thread's name (or "Pick a conversation") is the page's h1.
          On a phone the nav bar already says MESSAGES, so this would be the
          second header that the shell's compact PageHeader got rid of
          everywhere else. Static: it used to rise and wipe in on every visit
          to Messages, the same "page load" replay the app-wide header lost;
          so did the names below, in a cascade. */}
      <header className="px-2 pb-4 pt-6 max-md:hidden md:pt-8">
        <h2 className="pb-[0.08em] text-[calc(40px*var(--text-scale,1))] leading-none font-semibold uppercase tracking-[-0.045em] text-ink">
          Messages
        </h2>
        <span
          aria-hidden
          className="mt-3 block h-[3px] w-12 rounded-full"
          style={{ backgroundColor: accentVar("messages") }}
        />
      </header>

      <Row
        href={`/messages/${GROUP_THREAD}`}
        active={groupActive}
        marker={<Users className="size-4 text-muted" aria-hidden />}
        name={GROUP_LABEL}
        preview={group?.preview ?? GROUP_HINT}
        at={group?.at}
        unread={group?.unread ?? 0}
        now={now}
              />

      {talking.length > 0 && <Heading>Conversations</Heading>}
      {talking.map((p) => {
        const t = threads[p.id]!;
        return (
          <Row
            key={p.id}
            href={`/messages/${p.id}`}
            active={pathname === `/messages/${p.id}`}
            marker={<Dot person={p} live={live[p.id] ?? "offline"} />}
            name={p.name}
            preview={t.preview}
            at={t.at}
            unread={t.unread}
            now={now}
                      />
        );
      })}

      {fresh.length > 0 && <Heading>Start a chat</Heading>}
      {fresh.map((p) => (
        <Row
          key={p.id}
          href={`/messages/${p.id}`}
          active={pathname === `/messages/${p.id}`}
          marker={<Dot person={p} live={live[p.id] ?? "offline"} />}
          name={p.name}
          unread={0}
          now={now}
                    quiet
        />
      ))}
    </nav>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="px-2 pb-1 pt-6 text-xs font-medium text-faint">
      {children}
    </h2>
  );
}

/**
 * Presence as a dot beside the name — the big type carries identity now, so
 * the avatar circle went. The ring is the person's colour, so their hue still
 * travels with them from the sidebar to the thread.
 */
function Dot({ person, live }: { person: PresencePerson; live: LiveState }) {
  return (
    <>
      <span
        className={cn("block size-2.5 rounded-full ring-2 ring-offset-2 ring-offset-surface", DOT[live])}
        style={{ ["--tw-ring-color" as string]: person.color }}
        aria-hidden
      />
      <span className="sr-only">
        {live === "online" ? "Online" : live === "away" ? "Away" : "Offline"}
      </span>
    </>
  );
}

/**
 * One conversation. A two-line cell: name (and, on desktop, the unread count
 * as a superscript) with the time at the trailing edge; the preview under it.
 * On a phone the unread count is a badge under the time instead, where a
 * thumb-scanning eye looks for it, the preview may take two lines (clamped,
 * long words broken) and the row is at least 56px, 44px for the quiet
 * directory rows. Pressed state and no text selection on touch: it's a control.
 */
function Row({
  href,
  active,
  marker,
  name,
  preview,
  at,
  unread,
  now,
  quiet,
}: {
  href: string;
  active: boolean;
  marker: React.ReactNode;
  name: string;
  preview?: string;
  at?: string;
  unread: number;
  now: number;
  /** Someone you've never messaged: smaller, sentence-case — the directory,
      not a conversation. */
  quiet?: boolean;
}) {
  const hot = unread > 0;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "chrome pressable group relative flex gap-3 overflow-hidden rounded-lg px-2 transition-colors duration-150",
        quiet ? "items-start py-1.5 touch:min-h-11 touch:items-center" : "items-start py-2.5 touch:min-h-14",
        !active && "hover:bg-raised/60"
      )}
    >
      {/* The active fill draws in from the left each time a row BECOMES
          active — same gesture as the sidebar's selected row. (Desktop in
          practice: on a phone the list is hidden while a thread is open.) */}
      {active && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 origin-left motion-safe:animate-[wipe-x_360ms_var(--ease-mac)_both]"
          style={{ backgroundColor: accentMix("messages", 14) }}
        />
      )}
      <span
        className={cn(
          "relative grid w-4 shrink-0 place-items-center",
          quiet ? "h-[1.25em] text-[calc(15px*var(--text-scale,1))]" : "h-[calc(22px*var(--text-scale,1))]"
        )}
      >
        {marker}
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="flex items-start gap-1.5">
          <span
            className={cn(
              "block min-w-0 truncate pb-[0.08em]",
              quiet
                ? "text-[calc(15px*var(--text-scale,1))] font-medium text-muted group-hover:text-ink"
                : "text-[calc(22px*var(--text-scale,1))] leading-none font-semibold uppercase tracking-[-0.03em] text-ink"
            )}
          >
            {name}
          </span>
          {/* Unread as a superscript in the Messages hue — the phone menu's
              device — instead of a pill in a ragged right column. Desktop;
              a phone shows the badge under the time instead. */}
          {hot && (
            <span
              className="shrink-0 font-mono text-[calc(13px*var(--text-scale,1))] font-medium tabular-nums max-md:hidden"
              style={{ color: accentVar("messages") }}
            >
              {unread}
              <span className="sr-only"> unread</span>
            </span>
          )}
        </span>
        {preview && (
          <span
            dir="auto"
            className={cn(
              "mt-1 block truncate text-[calc(13px*var(--text-scale,1))] max-md:line-clamp-2 max-md:whitespace-normal max-md:wrap-break-word",
              hot ? "text-ink" : "text-muted"
            )}
          >
            {preview}
          </span>
        )}
      </span>
      {(at || hot) && (
        <span className="relative flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
          {at && (
            <span className="font-mono text-xs text-faint">
              {formatRelative(at, new Date(now))}
            </span>
          )}
          {hot && (
            <span
              className="grid h-5 min-w-5 place-items-center rounded-full px-1.5 font-mono text-xs font-medium tabular-nums text-primary-ink md:hidden"
              style={{ backgroundColor: accentVar("messages") }}
            >
              {unread}
              <span className="sr-only"> unread</span>
            </span>
          )}
        </span>
      )}
      <LinkPending />
    </Link>
  );
}
