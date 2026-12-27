"use client";

import Link from "next/link";
import { useGlobalKeyboardInset } from "@/components/assistant/use-keyboard-inset";
import { LinkPending } from "@/components/shell/route-progress";
import { haptic } from "@/lib/native-bridge";
import { accentForPath, accentVar } from "@/lib/section-accent";
import { groupForPath, type PhoneTab } from "@/lib/nav-groups";
import { cn } from "@/lib/utils";

/**
 * The phone's bottom tab bar: up to five jobs (lib/nav-groups.ts decides which,
 * from the person's access). Phone only; desktop keeps the rail.
 *
 * - Translucent material over the content, the home-indicator inset below.
 *   Its full height is `--tabbar-h` (the (app) layout's shell CSS), which the
 *   content column pads by, so nothing ever sits under it.
 * - While the on-screen keyboard is open (`html[data-kb-open]`) it's gone and
 *   `--tabbar-h` is 0px, so a composer sits directly on the keyboard. The
 *   hiding is pure CSS; the attribute (and `--kb` on <html>) comes from
 *   useGlobalKeyboardInset, mounted here because the tab bar is on every team
 *   page, so it's maintained on every screen and not only where a composer
 *   happens to be mounted. It's ref-counted, so the composers' own copies
 *   don't fight it.
 * - Selected = the accent of the section you're in, on icon and label alike;
 *   a group tab (Build, Business, More) takes the hue of whichever section
 *   inside it is open. Unselected tabs stay neutral: a bar of five hues would
 *   say nothing.
 * - Tapping the tab you're on scrolls its root back to the top, or, from deeper
 *   in, goes back to that root, like iOS. Every tap gets a light haptic.
 * - Badges are state, not place, so they're the primary green whatever the
 *   tab's hue (DESIGN.md: an accent never colours an unread badge).
 */
export function TabBar({
  pathname,
  tabs,
  unreadMessages,
  moreBadge,
}: {
  pathname: string;
  tabs: PhoneTab[];
  /** Unread chat messages; null outside the chat audience. */
  unreadMessages: number | null;
  /** A count for the More tab (e.g. something urgent waiting in there). */
  moreBadge?: number | null;
}) {
  useGlobalKeyboardInset();
  // A section whose group has no tab for this person lives under More.
  const group = groupForPath(pathname);
  const activeGroup = tabs.some((tab) => tab.key === group) ? group : "more";
  // The hue of the place you're actually in, which for a group tab is the
  // section inside it (and for More's Account, nothing: the neutral green).
  const here = accentForPath(pathname);

  return (
    <nav
      aria-label="Tabs"
      className="chrome fixed inset-x-0 bottom-0 z-20 border-t border-line/70 bg-surface/80 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-xl backdrop-saturate-150 md:hidden [html[data-kb-open]_&]:hidden"
    >
      <ul className="flex h-12">
        {tabs.map((tab) => {
          const selected = tab.key === activeGroup;
          const atRoot = pathname === tab.href;
          const Icon = tab.icon;
          const count =
            tab.key === "messages" ? unreadMessages : tab.key === "more" ? moreBadge : null;
          const badge = typeof count === "number" && count > 0 ? count : null;
          const tint = selected
            ? here
              ? accentVar(here)
              : tab.accent
                ? accentVar(tab.accent)
                : "var(--primary-dim)"
            : undefined;
          return (
            <li key={tab.key} className="min-w-0 flex-1">
              <Link
                href={tab.href}
                // Full prefetch: these pages are dynamic and have no loading
                // boundary, so the default prefetch fetches nothing and a tap
                // would wait on the server render.
                prefetch
                aria-current={selected ? "page" : undefined}
                onClick={(e) => {
                  haptic("light");
                  if (selected && atRoot) {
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
                  !selected && "text-muted"
                )}
                style={tint ? { color: tint } : undefined}
              >
                {/* Lights the shell's progress bar while this tab's route
                    is still on its way (route-progress.tsx). */}
                <LinkPending />
                <span className="relative">
                  <Icon className="size-6" strokeWidth={selected ? 2.25 : 1.75} aria-hidden />
                  {badge !== null && (
                    <span
                      aria-hidden
                      className="absolute -end-2.5 -top-1 h-[18px] min-w-[18px] rounded-full bg-primary px-1 text-center font-mono text-[11px] font-semibold leading-[18px] text-primary-ink tabular-nums ring-2 ring-surface"
                    >
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "max-w-full truncate text-[calc(10px*var(--text-scale,1))] leading-none",
                    selected ? "font-semibold" : "font-medium"
                  )}
                >
                  {tab.label}
                  {badge !== null && (
                    <span className="sr-only">
                      , {badge} {tab.key === "messages" ? "unread" : "waiting"}
                    </span>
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
