"use client";

import { useRef, useState, useTransition } from "react";
import { LogOut, Search, Smile } from "lucide-react";
import { ListCell } from "@/components/ui/list-cell";
import { StatusButton, TeamSheet } from "@/components/shell/sidebar-presence";
import { signOut } from "@/lib/actions/account";
import { haptic } from "@/lib/native-bridge";
import { useLivePresence } from "@/lib/use-live-presence";
import type { PresencePerson } from "@/lib/types";

/** The neutral icon tile the More page uses for rows that aren't a section. */
function Tile({ children }: { children: React.ReactNode }) {
  return (
    <span className="grid size-7 place-items-center rounded-md bg-raised text-muted [&>svg]:size-4">
      {children}
    </span>
  );
}

/** Opens the command palette, the same event the desktop rail's Search fires. */
export function SearchCell() {
  return (
    <ListCell
      title="Search"
      leading={
        <Tile>
          <Search aria-hidden />
        </Tile>
      }
      onClick={() => window.dispatchEvent(new Event("open-command-palette"))}
    />
  );
}

/**
 * Who's around: the faces of whoever is online, and a tap opens the team
 * sheet with everyone's status (the phone's stand-in for the desktop panel's
 * hover cards).
 *
 * "Online" is the LIVE presence channel, the same signal as the desktop panel.
 * The last_seen_at stamp is only a bridge until the channel's first sync (an
 * empty map can't tell "still connecting" from "everyone left").
 */
export function TeamCell({ people, meId }: { people: PresencePerson[]; meId: string }) {
  const [open, setOpen] = useState(false);
  // Clock read once on mount, not during render (see sidebar-presence).
  const [now] = useState(() => Date.now());
  const live = useLivePresence(meId);
  const synced = Object.keys(live).length > 0;
  const online = people.filter((p) =>
    synced
      ? live[p.id] === "online"
      : p.last_seen_at && now - Date.parse(p.last_seen_at) < 5 * 60 * 1000
  );
  return (
    <>
      <ListCell
        title="Team"
        subtitle={online.length > 0 ? `${online.length} online now` : "Nobody online"}
        leading={
          <span className="flex -space-x-1.5 rtl:space-x-reverse">
            {(online.length > 0 ? online : people).slice(0, 3).map((p) => (
              <span
                key={p.id}
                style={{ backgroundColor: p.color }}
                className="grid size-7 place-items-center rounded-full border-2 border-surface text-[calc(10px*var(--text-scale,1))] font-semibold text-bg"
                aria-hidden
              >
                {p.name.slice(0, 1).toUpperCase()}
              </span>
            ))}
          </span>
        }
        chevron
        onClick={() => setOpen(true)}
      />
      <TeamSheet open={open} people={people} meId={meId} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * Your own status. The editor belongs to StatusButton (sidebar-presence.tsx),
 * so the row hosts that button and forwards a tap anywhere on the row to it:
 * the whole row is the target, and the button stays the one focusable control.
 */
export function StatusCell({ people, meId }: { people: PresencePerson[]; meId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onClick={(e) => {
        const button = ref.current?.querySelector("button");
        if (!button || button.contains(e.target as Node)) return;
        button.click();
      }}
      className="pressable cursor-pointer"
    >
      <ListCell
        title="Your status"
        leading={
          <Tile>
            <Smile aria-hidden />
          </Tile>
        }
        trailing={<StatusButton people={people} meId={meId} />}
      />
    </div>
  );
}

export function SignOutCell() {
  const [pending, start] = useTransition();
  return (
    <ListCell
      title={pending ? "Signing out…" : "Sign out"}
      destructive
      disabled={pending}
      leading={
        <Tile>
          <LogOut aria-hidden className="text-danger" />
        </Tile>
      }
      onClick={() => {
        haptic("warning");
        start(() => signOut());
      }}
    />
  );
}
