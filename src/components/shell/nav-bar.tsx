"use client";

import { useSyncExternalStore } from "react";
import { Search } from "lucide-react";
import { NotificationBell } from "@/components/shell/notification-bell";
import { StatusButton, TeamBar } from "@/components/shell/sidebar-presence";
import { GroupSwitcher } from "@/components/shell/group-switcher";
import { fallbackTitle, groupForPath, type PhoneTab } from "@/lib/nav-groups";
import type { MembersMap, Notification, PresencePerson } from "@/lib/types";

function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

/** True once the document has scrolled at all. A boolean snapshot, so React
    re-renders only when it flips, not on every scroll frame. */
function useScrolled() {
  return useSyncExternalStore(
    subscribeScroll,
    () => window.scrollY > 0,
    () => false
  );
}

/**
 * The phone's top bar, iOS-style: the screen's title, centred, in a
 * translucent bar that content scrolls under. Phone only; desktop has the rail.
 *
 * It owns the bar's MATERIAL (blur, safe-area inset, the hairline that only
 * appears once the page has scrolled) and a fallback title derived from the
 * route. The page's own title, back chevron and actions come from PageHeader,
 * whose nav slot is fixed over this bar and hides the fallback while it's on
 * the page (see components/shell/page-header.tsx for why it's done that way).
 *
 * Its height is `--navbar-h` (44px row + the team strip's `--teambar-h` + 1px
 * hairline + the top inset), set in the (app) layout's shell CSS; the group
 * switcher, when there is one, adds `--switcher-h` under it.
 *
 * Home keeps the person's own two controls at the trailing edge: status (or
 * Search, for people without status access) and the notification bell. Search
 * and status are always also in More, so all three stay within two taps from
 * anywhere. Home's PageHeader therefore must not pass `actions`.
 */
export function NavBar({
  pathname,
  tabs,
  notifications,
  members,
  presence,
  meId,
  canStatus,
}: {
  pathname: string;
  tabs: PhoneTab[];
  notifications: Notification[];
  members: MembersMap;
  presence: PresencePerson[] | null;
  meId: string;
  canStatus: boolean;
}) {
  const scrolled = useScrolled();
  const group = groupForPath(pathname);
  const tab = tabs.find((t) => t.key === group);
  const switcher =
    (group === "build" || group === "business") && tab && tab.items.length > 1 ? tab : null;
  const home = pathname === "/";
  const status = canStatus && presence && presence.some((p) => p.id === meId);

  return (
    <header
      data-scrolled={scrolled ? "" : undefined}
      className="chrome fixed inset-x-0 top-0 z-20 border-b border-transparent bg-surface/80 pl-[max(0.25rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 transition-[border-color] duration-150 data-[scrolled]:border-line md:hidden"
    >
      <div className="relative flex h-11 items-center">
        {/* Same box as PageHeader's slot title, so a page that has one lands
            exactly where the fallback was. */}
        <div className="pointer-events-none absolute inset-x-[5.75rem] inset-y-0 flex items-center justify-center">
          <p
            data-nav-fallback
            className="truncate text-[calc(16px*var(--text-scale,1))] font-semibold uppercase tracking-[0.03em] text-ink [[data-shell=app]:has([data-nav-slot])_&]:invisible"
          >
            {fallbackTitle(pathname)}
          </p>
        </div>
        {home && (
          <div className="ms-auto flex items-center">
            {status && presence ? (
              <div className="grid size-11 place-items-center">
                <StatusButton people={presence} meId={meId} />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event("open-command-palette"))}
                aria-label="Search"
                className="pressable grid size-11 place-items-center rounded-full text-ink"
              >
                <Search className="size-5" aria-hidden />
              </button>
            )}
            <div className="grid size-11 place-items-center">
              <NotificationBell notifications={notifications} members={members} />
            </div>
          </div>
        )}
      </div>
      {/* The team strip, on every screen; hidden while the keyboard is up so
          a chat keeps its room (--teambar-h drops to 0px with it). */}
      {status && presence && presence.length > 1 && (
        <TeamBar
          people={presence}
          meId={meId}
          className="px-1 [:root[data-kb-open]_&]:hidden"
        />
      )}
      {switcher && <GroupSwitcher pathname={pathname} items={switcher.items} />}
    </header>
  );
}
