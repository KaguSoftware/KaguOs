"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { useGlobalKeyboardInset } from "@/components/assistant/use-keyboard-inset";
import { haptic } from "@/lib/native-bridge";
import { cn } from "@/lib/utils";

export type PortalTab = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Is this tab the one you're in? Decided by the rail's own rule. */
  active: boolean;
  /** Count pill. Null or 0 renders nothing. */
  badge?: number | null;
  /** Amber for "you owe us input", danger for "money is late". */
  tone?: "attention" | "urgent";
  /** Spoken after the label when there is a badge ("2 past due"). */
  badgeLabel?: string;
};

/**
 * The portal's bottom tab bar: its four destinations, phone only (the desktop
 * rail in portal-sidebar.tsx is untouched).
 *
 * The same object as the team's bar (components/shell/tab-bar.tsx), drawn the
 * same way so the two apps feel like one product, but its own component: that
 * one decides its active tab with the team's `groupForPath` and tints by
 * section accent, neither of which means anything to a client.
 *
 * - Translucent material over the content, the home-indicator inset below.
 *   Its full height is the portal layout's `--tabbar-h`, which the content
 *   column pads by, so nothing ever sits under it.
 * - Gone while the on-screen keyboard is open (`html[data-kb-open]`, and the
 *   layout drops `--tabbar-h` to 0px then), so the intake form's fields and
 *   its Back / Next bar sit directly on the keyboard. The attribute comes from
 *   useGlobalKeyboardInset, mounted here because this bar is on every portal
 *   page; it's ref-counted, so other copies don't fight it.
 * - Selected = the green the desktop rail uses for its active row. The portal
 *   has no section hues.
 * - Badges keep the rail's state colours: amber for packs to finish, danger
 *   for invoices past due.
 * - Tapping the tab you're on scrolls back to the top, like iOS. Every tap gets
 *   a light haptic.
 *
 * Logical sides throughout, so the order mirrors in Arabic without any code:
 * the list follows `dir` on <html>. The safe-area insets are physical, hence
 * the physical pl/pr around them.
 */
export function PortalTabBar({
  tabs,
  pathname,
  label,
}: {
  tabs: PortalTab[];
  pathname: string;
  /** The nav's accessible name ("Portal"), in the reader's language. */
  label: string;
}) {
  useGlobalKeyboardInset();

  return (
    <nav
      aria-label={label}
      className="chrome fixed inset-x-0 bottom-0 z-20 border-t border-line/70 bg-surface/80 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-xl backdrop-saturate-150 md:hidden [html[data-kb-open]_&]:hidden"
    >
      <ul className="flex h-12">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const atRoot = pathname === tab.href;
          const badge = typeof tab.badge === "number" && tab.badge > 0 ? tab.badge : null;
          return (
            <li key={tab.href} className="min-w-0 flex-1">
              <Link
                href={tab.href}
                aria-current={tab.active ? "page" : undefined}
                onClick={(e) => {
                  haptic("light");
                  if (tab.active && atRoot) {
                    e.preventDefault();
                    window.scrollTo({
                      top: 0,
                      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                        ? "auto"
                        : "smooth",
                    });
                  }
                }}
                className={cn(
                  "pressable flex h-12 flex-col items-center justify-center gap-1 px-0.5",
                  tab.active ? "text-primary-dim" : "text-muted"
                )}
              >
                <span className="relative">
                  <Icon className="size-6" strokeWidth={tab.active ? 2.25 : 1.75} aria-hidden />
                  {badge !== null && (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute -end-2.5 -top-1 h-[18px] min-w-[18px] rounded-full px-1 text-center font-mono text-[11px] font-semibold leading-[18px] tabular-nums ring-2 ring-surface",
                        tab.tone === "urgent" ? "bg-danger text-bg" : "bg-amber text-bg"
                      )}
                    >
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "max-w-full truncate text-[calc(10px*var(--text-scale,1))] leading-none",
                    tab.active ? "font-semibold" : "font-medium"
                  )}
                >
                  {tab.label}
                  {badge !== null && tab.badgeLabel && (
                    <span className="sr-only">, {tab.badgeLabel}</span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
