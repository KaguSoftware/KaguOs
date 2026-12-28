"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { accentForPath, accentMix, accentVar } from "@/lib/section-accent";
import {
  SIDEBAR_COOKIE,
  SIDEBAR_COOKIE_MAX_AGE,
  TAB_LAST_COOKIE,
  TAB_LAST_COOKIE_MAX_AGE,
} from "@/lib/sidebar-pref";
import {
  ADMIN_ITEM,
  ASSISTANT_ITEM,
  URGENT_ITEM,
  HIDDEN_NAV,
  isActive,
  phoneTabs,
  serializeLastSections,
  switchGroupForPath,
  visibleNav,
  type LastSections,
  type NavItem,
} from "@/lib/nav-groups";
import { RiseText } from "@/components/ui/rise-text";
import type { Section } from "@/lib/types";
import { signOut } from "@/lib/actions/account";
import { Logo } from "@/components/shell/logo";
import { NotificationBell } from "@/components/shell/notification-bell";
import { SidebarPresence } from "@/components/shell/sidebar-presence";
import { NavBar } from "@/components/shell/nav-bar";
import { TabBar } from "@/components/shell/tab-bar";
import { LinkPending, RouteProgress } from "@/components/shell/route-progress";
import type { MembersMap, Notification, PresencePerson } from "@/lib/types";

// The destinations (NAV, ADMIN_ITEM, ASSISTANT_ITEM, URGENT_ITEM) and the
// access filter live in lib/nav-groups.ts, shared with the phone's tab bar and
// More page, so the rail and the phone can never disagree about who sees what.

function NavLink({
  item,
  pathname,
  badge,
  collapsed,
  folding,
  index = 0,
}: {
  item: NavItem;
  pathname: string;
  /** Position in the rail — staggers the label's rise on first paint. */
  index?: number;
  /** Unread count pill, right-aligned. Hidden at 0/null — a permanent "0" is noise. */
  badge?: number | null;
  /** Icon-only rail: the label moves into the tooltip, the count becomes a dot. */
  collapsed?: boolean;
  /** The rail is about to collapse — the label sinks out first. */
  folding?: boolean;
}) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  const unread = typeof badge === "number" && badge > 0 ? badge : null;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      // The label is the accessible name in both states; collapsed it also
      // becomes the native tooltip, so the rail stays learnable by hover.
      aria-label={item.label}
      title={collapsed ? item.label : undefined}
      className={cn(
        "relative flex items-center overflow-hidden rounded-md py-1.5 text-sm transition-colors duration-150",
        collapsed ? "justify-center px-0" : "gap-2.5 px-2.5",
        active ? "text-ink" : "text-muted hover:bg-raised/60 hover:text-ink"
      )}
    >
      {/* The accent only exists while selected — an always-coloured rail would
          be a rainbow, and the point is to mark ONE row. It wipes in from the
          left each time the row BECOMES active (mounting is the trigger), so
          moving between sections draws the eye to where you landed. */}
      {active && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 origin-left motion-safe:animate-[wipe-x_360ms_var(--ease-mac)_both]"
          style={{ backgroundColor: accentMix(item.accent, 16) }}
        />
      )}
      <span className={cn("relative", collapsed && "grid size-5 place-items-center")}>
        <Icon
          className="size-4"
          style={active ? { color: accentVar(item.accent) } : undefined}
          aria-hidden
        />
        {/* Collapsed there's no room for a count, but silence would be worse
            than imprecision — an unread dot still says "something's waiting". */}
        {collapsed && unread !== null && (
          <span
            className="absolute -right-1 -top-1 size-2 rounded-full bg-primary ring-2 ring-surface"
            aria-hidden
          />
        )}
      </span>
      <LinkPending />
      {/* Labels rise out of their row in turn on first paint and on every
          expand — the rail persists across navigations, so never per click. */}
      {!collapsed && (
        <RiseText duration={600} className="relative" delay={index * 40 + 120} folding={folding}>
          {item.label}
        </RiseText>
      )}
      {!collapsed && unread !== null && (
        <span className="relative ml-auto rounded-full bg-primary px-1.5 font-mono text-[calc(11px*var(--text-scale,1))] font-medium text-primary-ink">
          {unread}
        </span>
      )}
      {collapsed && unread !== null && (
        <span className="sr-only">{unread} unread</span>
      )}
    </Link>
  );
}

/** The sidebar's three lists: your day, the build work, then the rest. */
function navCluster(href: string) {
  if (["/", "/agreed", "/calendar"].includes(href)) return "day";
  if (["/work", "/debug", "/testing"].includes(href)) return "build";
  return "rest";
}

/** Keep in sync with line-sink's duration on <RiseText folding>. */
const FOLD_MS = 150;

export function Sidebar({
  sections,
  isAdmin,
  showcase,
  name,
  email,
  notifications,
  members,
  presence,
  meId,
  unreadMessages,
  defaultCollapsed,
  lastSections,
  canStatus,
  finance = false,
  team = false,
}: {
  sections: Section[];
  isAdmin: boolean;
  showcase: boolean;
  name: string | null;
  email: string;
  notifications: Notification[];
  members: MembersMap;
  /** Team presence for the always-open panel; null when unavailable (showcase / no Work access). */
  presence: PresencePerson[] | null;
  meId: string;
  /** Unread chat messages (direct + group); null outside the chat audience. */
  unreadMessages: number | null;
  /** Read from the cookie in the layout, so the rail's FIRST paint is already right. */
  defaultCollapsed: boolean;
  /** The phone tab bar's last-used section per group, from the cookie in the
      layout, so the tabs' hrefs are right in the first paint too. */
  lastSections: LastSections;
  /** Status-section access (0052): live dots, statuses, and the status editor. */
  canStatus: boolean;
  /** In `fin_members` — shows the Finance destination (see lib/fin/access.ts). */
  finance?: boolean;
  /** In team_members: shows Agreed. */
  team?: boolean;
}) {
  const pathname = usePathname();
  const visible = visibleNav({ sections, isAdmin, showcase, finance, team }).filter(
    (item) => !HIDDEN_NAV.has(item.href)
  );

  // Desktop only — the phone has a tab bar instead, with nothing to
  // collapse. Seeded from the cookie so there's no expand-then-snap
  // on load (see lib/sidebar-pref.ts for why this isn't localStorage).
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  // Collapse is two steps: the labels sink into their masks (`folding`), THEN
  // the width goes — shrinking first would crush the text mid-animation.
  // Expanding needs no step: labels mount as the rail widens and rise on their
  // own. `sweep` re-keys the accent layer so it replays on every toggle.
  const [folding, setFolding] = useState(false);
  const [sweep, setSweep] = useState(0);
  const setRail = useCallback((next: boolean) => {
    const commit = () => {
      setFolding(false);
      setCollapsed(next);
      document.cookie = `${SIDEBAR_COOKIE}=${next ? "1" : "0"}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}; SameSite=Lax`;
    };
    setSweep((n) => n + 1);
    if (next && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFolding(true);
      window.setTimeout(commit, FOLD_MS);
    } else {
      commit();
    }
  }, []);
  const pathAccent = accentForPath(pathname);
  const railAccent = pathAccent ?? "dashboard";

  // The phone tabs remember the last section used in Build and in Business.
  // Adopted DURING RENDER as the path enters one, not in an effect, so the tab
  // already points at the section you're in when this navigation paints (the
  // same prop-adoption pattern as board.tsx / reminders.tsx). The cookie that
  // carries it to the next server render is written after commit.
  const [last, setLast] = useState(lastSections);
  const entered = switchGroupForPath(pathname);
  if (entered && last[entered.group] !== entered.href) {
    setLast({ ...last, [entered.group]: entered.href });
  }
  useEffect(() => {
    document.cookie = `${TAB_LAST_COOKIE}=${serializeLastSections(last)}; path=/; max-age=${TAB_LAST_COOKIE_MAX_AGE}; SameSite=Lax`;
  }, [last]);
  const tabs = phoneTabs({ sections, isAdmin, showcase, finance, team }, last);

  return (
    <>
      {/* Desktop sidebar. Collapsed it keeps every destination reachable —
          icons stay, labels move into tooltips — so it's a narrower rail, not
          a hidden menu. Only the width animates; nothing slides, because the
          content column reflowing beside it is already the motion. */}
      <aside
        // Read by the (app) layout's shell CSS to publish --rail-w on <html>.
        data-rail={collapsed ? "collapsed" : "expanded"}
        className={cn(
          "sticky top-0 z-30 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface md:flex",
          "transition-[width] duration-300 ease-mac motion-reduce:transition-none",
          collapsed ? "w-14" : "w-56"
        )}
      >
        {/* The section's hue draws across the rail on every toggle. Its own
            clipping wrapper — overflow-hidden on the aside would clip the
            notification popover. */}
        {sweep > 0 && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
            <span
              key={sweep}
              className="absolute inset-0 origin-left motion-safe:animate-[rail-sweep_520ms_var(--ease-mac)_both] motion-reduce:hidden"
              style={{ backgroundColor: accentMix(railAccent, 22) }}
            />
          </div>
        )}
        <div
          className={cn(
            "relative flex shrink-0 items-center pb-5 pt-5",
            collapsed ? "flex-col gap-3 px-2" : "justify-between px-4"
          )}
        >
          <Link
            href="/"
            aria-label="KaguOs: go to dashboard"
            title={collapsed ? "KaguOs: go to dashboard" : undefined}
            className="flex items-center gap-2.5 rounded-md transition-opacity duration-150 hover:opacity-80"
          >
            <Logo size={24} />
            {!collapsed && (
              <RiseText duration={600} className="relative" delay={60} folding={folding}>
                <span className="text-[calc(15px*var(--text-scale,1))] font-semibold tracking-tight">KaguOs</span>
              </RiseText>
            )}
          </Link>
          <div className={cn("flex items-center", collapsed ? "flex-col gap-1" : "gap-0.5")}>
            <NotificationBell
              notifications={notifications}
              members={members}
              align="left"
            />
            {/* Sits with the bell, at the top of the rail — the two controls
                that act on the sidebar itself, rather than on a destination. */}
            <button
              type="button"
              onClick={() => setRail(!collapsed)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="shrink-0 rounded-md p-1.5 text-faint transition-colors duration-150 hover:bg-raised hover:text-ink"
            >
              {collapsed ? (
                <PanelLeftOpen className="size-4" aria-hidden />
              ) : (
                <PanelLeftClose className="size-4" aria-hidden />
              )}
            </button>
          </div>
        </div>
        <div className="shrink-0 px-2 pb-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("open-command-palette"))}
            aria-label="Search"
            title={collapsed ? "Search  ⌘K" : undefined}
            className={cn(
              "flex w-full items-center rounded-md border border-line py-1.5 text-[calc(13px*var(--text-scale,1))] text-faint transition-colors duration-150 hover:border-line-strong hover:text-muted",
              collapsed ? "justify-center px-0" : "gap-2.5 px-2.5"
            )}
          >
            <Search className="size-3.5" aria-hidden />
            {!collapsed && (
              <>
                <RiseText duration={600} className="relative" delay={90} folding={folding}>Search…</RiseText>
                <kbd className="ml-auto rounded border border-line px-1 font-mono text-[calc(10px*var(--text-scale,1))]">
                  ⌘K
                </kbd>
              </>
            )}
          </button>
        </div>
        {/* The part that scrolls on a short window, so Account and Sign out below
            stay in reach. pt-1/-mt-1 leaves the first row's focus ring room. */}
        <div className="scrollbar-none -mt-1 flex min-h-0 flex-1 flex-col overflow-y-auto pt-1">
          <nav className="flex-1 space-y-0.5 px-2 pb-1" aria-label="Sections">
            {visible.map((item, i) => (
              <Fragment key={item.href}>
              {/* A rule between kinds of place, so the eye has three short
                  lists to scan instead of one long one. */}
              {i > 0 && navCluster(item.href) !== navCluster(visible[i - 1].href) && (
                <hr className="my-2 border-line" />
              )}
              <NavLink
                item={item}
                index={i}
                pathname={pathname}
                badge={item.href === "/messages" ? unreadMessages : null}
                collapsed={collapsed}
                folding={folding}
              />
              </Fragment>
            ))}
            {isAdmin ? (
              <>
                <hr className="my-2 border-line" />
                <NavLink
                  item={ASSISTANT_ITEM}
                  index={visible.length}
                  pathname={pathname}
                  collapsed={collapsed}
                  folding={folding}
                />
                <NavLink
                  item={ADMIN_ITEM}
                  index={visible.length + 1}
                  pathname={pathname}
                  collapsed={collapsed}
                  folding={folding}
                />
              </>
            ) : (
              <NavLink
                item={URGENT_ITEM}
                index={visible.length}
                pathname={pathname}
                collapsed={collapsed}
                folding={folding}
              />
            )}
          </nav>
          {presence && presence.length > 0 && (
            <SidebarPresence
              people={presence}
              meId={meId}
              collapsed={collapsed}
              onExpand={() => setRail(false)}
              canStatus={canStatus}
            />
          )}
        </div>
        <div
          className={cn(
            "flex shrink-0 items-center border-t border-line",
            collapsed ? "flex-col gap-1 p-2" : "gap-2 p-3"
          )}
        >
          <Link
            href="/account"
            aria-label={`Account, ${name || email}`}
            title={collapsed ? `${name || email}, account` : undefined}
            className={cn(
              "rounded-md transition-colors duration-150 hover:bg-raised",
              collapsed
                ? "grid size-9 place-items-center text-[calc(11px*var(--text-scale,1))] font-medium text-muted"
                : "min-w-0 flex-1 px-2 py-1.5"
            )}
          >
            {collapsed ? (
              (name || email).slice(0, 2).toUpperCase()
            ) : (
              <>
                <RiseText duration={600} className="relative" delay={visible.length * 40 + 200} folding={folding}>
                  <span className="block truncate text-[calc(13px*var(--text-scale,1))] font-medium text-ink">
                    {name || email}
                  </span>
                </RiseText>
                <RiseText duration={600} className="relative" delay={visible.length * 40 + 240} folding={folding}>
                  <span className="block truncate text-xs text-faint">{email}</span>
                </RiseText>
              </>
            )}
          </Link>
          {/* Sign-out is destructive and lives behind the label when the rail
              is narrow — a lone icon next to the avatar is too easy to mis-tap. */}
          {!collapsed && (
            <form action={signOut}>
              <button
                type="submit"
                title="Sign out"
                aria-label="Sign out"
                className="rounded-md p-2 text-muted transition-colors duration-150 hover:bg-raised hover:text-ink"
              >
                <LogOut className="size-4" aria-hidden />
              </button>
            </form>
          )}
        </div>
      </aside>

      {/* Phone: an iOS nav bar on top and a tab bar at the bottom, in place
          of the old top bar + hamburger + full-screen menu. The menu's other
          contents (account, sign-out, search, team status, legal) live on the
          More tab, app/(app)/more. */}
      <NavBar
        pathname={pathname}
        tabs={tabs}
        notifications={notifications}
        members={members}
        presence={presence}
        meId={meId}
        canStatus={canStatus}
      />
      <TabBar pathname={pathname} tabs={tabs} unreadMessages={unreadMessages} />
      {/* The one navigation progress bar, phone and desktop. There are no
          bar-only loading.tsx files: the previous screen stays up until the
          next is ready, and this lights while a link or the switcher is
          pending (see route-progress.tsx). Mounted here, outside the content
          column, so it takes the route's accent from the path. */}
      <RouteProgress color={pathAccent ? accentVar(pathAccent) : undefined} />
    </>
  );
}
