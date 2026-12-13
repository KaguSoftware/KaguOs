"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronLeft, UserRound } from "lucide-react";
import { LanguageSwitch } from "@/components/portal/language-toggle";
import type { Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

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
 * The portal's phone top bar, iOS-style, in place of the old site header
 * (logo, account icon, hamburger). Phone only; desktop has the rail.
 *
 * Drawn exactly like the team's nav bar (components/shell/nav-bar.tsx):
 * translucent material that content scrolls under, the top safe-area inset,
 * and a hairline that only appears once the page has scrolled. Its height is
 * the portal layout's `--navbar-h` (44px row + 1px hairline + the top inset).
 *
 * The team's PageHeader puts each page's title into that bar through a slot
 * that only exists inside the team shell; the portal keeps its full display
 * header instead (PageHeader renders it at every size outside the team
 * shell), so this bar works like an iOS large-title screen: the big title is
 * the page's own, and the bar's small title fades in once it has scrolled
 * away. The intake form has no display header (its sticky status bar names
 * the business), so there the title shows from the start.
 *
 * - Leading: the account (where sign-out and the legal links live on a
 *   phone), or a back chevron on a sub-page: the account page (back to the
 *   dashboard), and one business's pack when there are several (back to the
 *   list of packs; with one pack the list doesn't exist, the Inputs tab goes
 *   straight to the pack, so the account icon stays). The chevron mirrors in
 *   Arabic.
 * - Trailing: the language switch, so it is reachable from every screen
 *   before anything else has to be read.
 */
export function PortalNavBar({
  pathname,
  locale,
  severalPacks,
  labels,
}: {
  pathname: string;
  locale: Locale;
  /** More than one input pack, so /portal/inputs is a list with packs below it. */
  severalPacks: boolean;
  labels: {
    navDashboard: string;
    navInputs: string;
    navProgress: string;
    navFinance: string;
    yourAccount: string;
    back: string;
    language: string;
  };
}) {
  const scrolled = useScrolled();
  const account = pathname === "/portal/account" || pathname.startsWith("/portal/account/");
  // The pack itself has no large title on the page to scroll away.
  const noLargeTitle = pathname.startsWith("/portal/inputs/");
  const backHref = account ? "/portal" : severalPacks && noLargeTitle ? "/portal/inputs" : null;

  const title = account
    ? labels.yourAccount
    : pathname.startsWith("/portal/inputs")
      ? labels.navInputs
      : pathname.startsWith("/portal/progress")
        ? labels.navProgress
        : pathname.startsWith("/portal/finance")
          ? labels.navFinance
          : labels.navDashboard;

  return (
    <header
      data-scrolled={scrolled ? "" : undefined}
      className="chrome fixed inset-x-0 top-0 z-20 border-b border-transparent bg-surface/80 pl-[max(0.25rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 transition-[border-color] duration-150 data-[scrolled]:border-line md:hidden"
    >
      <div className="relative flex h-11 items-center">
        {backHref ? (
          <Link
            href={backHref}
            aria-label={labels.back}
            className="pressable grid size-11 shrink-0 place-items-center rounded-full text-ink"
          >
            <ChevronLeft className="size-5 rtl:-scale-x-100" aria-hidden />
          </Link>
        ) : (
          <Link
            href="/portal/account"
            aria-label={labels.yourAccount}
            className="pressable grid size-11 shrink-0 place-items-center rounded-full text-ink"
          >
            <UserRound className="size-5" aria-hidden />
          </Link>
        )}

        {/* Centred on the screen, clear of the 44px button on either side. */}
        <div className="pointer-events-none absolute inset-x-[3.25rem] inset-y-0 flex items-center justify-center">
          <p
            className={cn(
              "truncate text-[calc(16px*var(--text-scale,1))] font-semibold uppercase tracking-[0.03em] text-ink transition-opacity duration-150 motion-reduce:transition-none rtl:normal-case rtl:tracking-normal",
              !noLargeTitle && !scrolled && "opacity-0"
            )}
          >
            {title}
          </p>
        </div>

        <LanguageSwitch current={locale} label={labels.language} className="ms-auto" />
      </div>
    </header>
  );
}
