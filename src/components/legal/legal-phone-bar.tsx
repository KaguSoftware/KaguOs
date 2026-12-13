"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

/** True once the document has scrolled at all (a boolean snapshot, so React
    re-renders only when it flips). */
function useScrolled() {
  return useSyncExternalStore(
    subscribeScroll,
    () => window.scrollY > 0,
    () => false
  );
}

/**
 * Is the previous history entry one of ours? Then the back chevron can
 * simply go back, to wherever the page was opened from (the team's More tab,
 * the portal's Account), instead of always landing on `/`.
 *
 * The Navigation API answers exactly that: its history only lists this
 * origin's entries, so `canGoBack` is false when the page was opened from a
 * search result or a store listing. Where it doesn't exist yet, a same-origin
 * referrer is the fallback; it misses a client-side arrival in those
 * browsers, which then falls back to `/`, the old behaviour.
 */
function canGoBackInApp(): boolean {
  const nav = (window as { navigation?: { canGoBack?: boolean } }).navigation;
  if (typeof nav?.canGoBack === "boolean") return nav.canGoBack;
  try {
    return (
      window.history.length > 1 &&
      document.referrer !== "" &&
      new URL(document.referrer).origin === window.location.origin
    );
  } catch {
    return false;
  }
}

/**
 * The legal pages' phone top bar. These pages are outside both app shells
 * (the store reviewer and a signed-out visitor see them too), so neither
 * shell's nav bar exists here; this is the same object drawn the same way:
 * translucent material, the top safe-area inset, a hairline once the page has
 * scrolled, a 44px back chevron (mirrored in Arabic) at the leading edge and
 * the page's control at the trailing one. The document title fades into the
 * bar once the large title has scrolled away, like an iOS large-title screen.
 *
 * Fixed rather than sticky so it can span the full width under the side
 * insets; the page pads its top by the bar's height (44px row + 1px
 * hairline + the top inset). Phone only.
 */
export function LegalPhoneBar({
  backHref,
  backLabel,
  title,
  trailing,
}: {
  /** Where the chevron goes when there is no in-app history to go back to. */
  backHref: string;
  /** "Back to KaguOs", in the page's language. The button's accessible name. */
  backLabel: string;
  title: string;
  trailing?: React.ReactNode;
}) {
  const scrolled = useScrolled();
  return (
    <header
      data-scrolled={scrolled ? "" : undefined}
      className="chrome fixed inset-x-0 top-0 z-20 border-b border-transparent bg-surface/80 pl-[max(0.25rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 transition-[border-color] duration-150 data-[scrolled]:border-line md:hidden"
    >
      <div className="relative flex h-11 items-center">
        <Link
          href={backHref}
          aria-label={backLabel}
          onClick={(event) => {
            if (!canGoBackInApp()) return;
            event.preventDefault();
            window.history.back();
          }}
          className="pressable grid size-11 shrink-0 place-items-center rounded-full text-ink"
        >
          <ChevronLeft className="size-5 rtl:-scale-x-100" aria-hidden />
        </Link>
        <div className="pointer-events-none absolute inset-x-[3.25rem] inset-y-0 flex items-center justify-center">
          <p
            aria-hidden
            className={cn(
              "truncate text-[calc(16px*var(--text-scale,1))] font-semibold text-ink transition-opacity duration-150 motion-reduce:transition-none",
              !scrolled && "opacity-0"
            )}
          >
            {title}
          </p>
        </div>
        {trailing && <div className="ms-auto flex items-center">{trailing}</div>}
      </div>
    </header>
  );
}
