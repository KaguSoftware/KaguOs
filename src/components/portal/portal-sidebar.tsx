"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Receipt,
  Route,
  type LucideIcon,
} from "lucide-react";
import { signOut } from "@/lib/actions/account";
import { Logo } from "@/components/shell/logo";
import { PortalNavBar } from "@/components/portal/portal-nav-bar";
import { PortalTabBar } from "@/components/portal/portal-tab-bar";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { RiseText } from "@/components/ui/rise-text";

/**
 * The client's rail — the same shape the team's sidebar has, and deliberately
 * so.
 *
 * The portal used to be one bar with one destination, on the argument that a
 * sidebar would be six-sevenths empty. That was true when the portal was a
 * single form. It now has four places to be, two of which (money, progress) are
 * things a client checks repeatedly and one of which (inputs) is a long job
 * done over several sittings — and a top bar makes "where am I?" and "what else
 * is there?" both invisible.
 *
 * What it is NOT is the teammate rail with items removed. That component
 * carries presence, the command palette, the notification bell, section
 * membership and a collapse preference cookie — every one of which is a thing a
 * client must never see, and every future addition to it would be a leak
 * waiting for someone to forget the conditional. Same reason the two shells are
 * separate route groups: nothing reaches a client unless it is written here.
 *
 * ── The two counts ──────────────────────────────────────────────────────────
 *
 * The rail carries numbers rather than being a list of names: how many packs
 * still need finishing, how many invoices are past due. Both are the reason
 * somebody opens the portal at all, and a client who has nothing outstanding
 * should be able to see that from any page without navigating.
 *
 * ── On a phone ──────────────────────────────────────────────────────────────
 *
 * The rail is desktop only. Four destinations is exactly what a bottom tab bar
 * is for, so a phone gets one (portal-tab-bar.tsx, same counts on the same
 * tabs) and an iOS nav bar on top (portal-nav-bar.tsx: title, account, the
 * language switch) instead of the old logo header and full-screen menu. What
 * lived only in that menu moved to the account page: sign-out and the legal
 * links.
 */

/**
 * The rail's own words, already resolved to one language by the layout.
 *
 * A bundle of plain strings rather than the `PortalDict` itself: this is a
 * client component, and half of that dictionary is FUNCTIONS — which do not
 * cross the server/client boundary. Resolving them in the layout (where the
 * cookie is read) and sending strings keeps the boundary serialisable and the
 * rail ignorant of locales.
 */
export type PortalNavLabels = {
  dashboardAria: string;
  portalNav: string;
  yourAccount: string;
  accountAria: string;
  signOut: string;
  /** The phone nav bar's back chevron (account page). */
  back: string;
  /** The phone nav bar's language switch. */
  language: string;
  /** Spoken after the tab bar's count badges: "2 packs to finish", "1 past due". */
  packsBadge: string;
  overdueBadge: string;
  navDashboard: string;
  navDashboardHint: string;
  navInputs: string;
  navInputsHint: string;
  navProgress: string;
  navProgressHint: string;
  navFinance: string;
  navFinanceHint: string;
};

type PortalNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  hint: string;
  /** Count pill. Null or 0 renders nothing — a permanent "0" is noise. */
  badge?: number | null;
  /** Amber for "you owe us input", danger for "money is late". */
  tone?: "attention" | "urgent";
};

function useNav(
  labels: PortalNavLabels,
  packsOpen: number,
  overdue: number
): PortalNavItem[] {
  return [
    {
      href: "/portal",
      label: labels.navDashboard,
      icon: LayoutDashboard,
      hint: labels.navDashboardHint,
    },
    {
      href: "/portal/inputs",
      label: labels.navInputs,
      icon: ClipboardList,
      hint: labels.navInputsHint,
      badge: packsOpen,
      tone: "attention",
    },
    {
      href: "/portal/progress",
      label: labels.navProgress,
      icon: Route,
      hint: labels.navProgressHint,
    },
    {
      href: "/portal/finance",
      label: labels.navFinance,
      icon: Receipt,
      hint: labels.navFinanceHint,
      badge: overdue,
      tone: "urgent",
    },
  ];
}

/**
 * `/portal` must match ONLY itself — every other route in the shell starts with
 * it, so a prefix test would light the dashboard up on all four pages.
 */
function isActive(pathname: string, href: string) {
  if (href === "/portal") return pathname === "/portal";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Badge({ count, tone }: { count: number; tone: PortalNavItem["tone"] }) {
  return (
    <span
      className={cn(
        "ms-auto rounded-full px-1.5 font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs font-medium",
        tone === "urgent"
          ? "bg-danger/15 text-danger"
          : "bg-amber/15 text-amber"
      )}
    >
      {count}
    </span>
  );
}

function NavRow({
  item,
  pathname,
  index = 0,
}: {
  item: PortalNavItem;
  pathname: string;
  /** Position in the list — staggers the label's rise. */
  index?: number;
}) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  const count = typeof item.badge === "number" && item.badge > 0 ? item.badge : null;

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-2.5 overflow-hidden rounded-md px-2.5 py-1.5 text-sm transition-colors duration-150",
        active ? "text-ink" : "text-muted hover:bg-raised/60 hover:text-ink"
      )}
    >
      {/* The selected row's fill. Static: it used to wipe in from the start
          edge, which replayed on every route change and made each click look
          like a page load. The labels still rise in once, when the rail first
          mounts (the layout keeps it mounted across navigations). */}
      {active && (
        <span aria-hidden className="pointer-events-none absolute inset-0 bg-primary/15" />
      )}
      <Icon className={cn("relative size-4", active && "text-primary-dim")} aria-hidden />
      <span className="relative min-w-0 flex-1">
        <RiseText delay={index * 45 + 120} duration={600} innerClassName="truncate">
          {item.label}
        </RiseText>
      </span>
      {count !== null && (
        <span className="relative ms-auto">
          <Badge count={count} tone={item.tone} />
        </span>
      )}
    </Link>
  );
}

export function PortalSidebar({
  labels,
  name,
  email,
  locale,
  inputsHref,
  packsOpen,
  overdue,
}: {
  labels: PortalNavLabels;
  name: string | null;
  email: string;
  /** The server's locale, for the phone nav bar's language switch. */
  locale: Locale;
  /**
   * Where the phone's Inputs tab goes: straight to the pack when there is only
   * one (/portal/inputs would redirect there anyway), so the tab is "at root"
   * on the pack and a second tap scrolls to the top instead of re-navigating.
   */
  inputsHref: string;
  /** Packs not yet sent, across every business. */
  packsOpen: number;
  /** Unpaid invoices past their due date, across every business. */
  overdue: number;
}) {
  const pathname = usePathname();
  const items = useNav(labels, packsOpen, overdue);

  return (
    <>
      <aside className="sticky top-0 z-30 hidden h-dvh w-56 shrink-0 flex-col border-e border-line bg-surface md:flex">
        <div className="px-4 pb-5 pt-5">
          <Link
            href="/portal"
            aria-label={labels.dashboardAria}
            className="flex items-center gap-2.5 rounded-md transition-opacity duration-150 hover:opacity-80"
          >
            <Logo size={24} />
            <span className="text-[calc(15px*var(--text-scale,1))] font-semibold tracking-tight">
              KaguOs
            </span>
          </Link>
        </div>

        <nav className="flex-1 space-y-0.5 px-2" aria-label={labels.portalNav}>
          {items.map((item, i) => (
            <NavRow key={item.href} item={item} pathname={pathname} index={i} />
          ))}
        </nav>

        <div className="flex items-center gap-2 border-t border-line p-3">
          <Link
            href="/portal/account"
            aria-label={labels.accountAria}
            className="min-w-0 flex-1 rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-raised"
          >
            <p className="truncate text-[calc(13px*var(--text-scale,1))] font-medium text-ink">
              {name || email}
            </p>
            <p className="truncate text-xs text-faint">{email}</p>
          </Link>
          <form action={signOut}>
            <button
              type="submit"
              title={labels.signOut}
              aria-label={labels.signOut}
              className="rounded-md p-2 text-muted transition-colors duration-150 hover:bg-raised hover:text-ink"
            >
              <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />
            </button>
          </form>
        </div>
      </aside>

      <PortalNavBar
        pathname={pathname}
        locale={locale}
        // `inputsHref` points at the list only when there is more than one
        // pack (the layout sends a single pack straight to its page).
        severalPacks={inputsHref === "/portal/inputs"}
        labels={{
          navDashboard: labels.navDashboard,
          navInputs: labels.navInputs,
          navProgress: labels.navProgress,
          navFinance: labels.navFinance,
          yourAccount: labels.yourAccount,
          back: labels.back,
          language: labels.language,
        }}
      />

      <PortalTabBar
        pathname={pathname}
        label={labels.portalNav}
        tabs={items.map((item) => ({
          href: item.href === "/portal/inputs" ? inputsHref : item.href,
          label: item.label,
          icon: item.icon,
          active: isActive(pathname, item.href),
          badge: item.badge,
          tone: item.tone,
          badgeLabel:
            item.tone === "urgent"
              ? labels.overdueBadge
              : item.tone === "attention"
                ? labels.packsBadge
                : undefined,
        }))}
      />
    </>
  );
}
