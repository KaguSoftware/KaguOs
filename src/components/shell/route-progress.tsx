"use client";

import { useCallback, useEffect, useSyncExternalStore, useTransition } from "react";
import { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { CURRENT_ACCENT } from "@/lib/section-accent";

/*
 * Navigation feedback without blanking the screen (spec §8).
 *
 * The team app has no generic loading.tsx: a segment's loading boundary swaps
 * the page for its fallback, which took the page-owned nav-bar slot (title,
 * back chevron) and the section switcher with it. Instead the previous screen
 * stays up until the next one is ready, and this ONE bar, mounted once in the
 * shell (shell/sidebar.tsx), says "working" while a navigation is pending.
 *
 * Pending comes from the controls that navigate, through a tiny store:
 * - <LinkPending /> inside a <Link> (useLinkStatus): the tab bar, ListCell
 *   rows, the rail, PageHeader's back chevron and NavAction;
 * - useNavPending(isPending) around a `startTransition(() => router.push())`:
 *   the group switcher, the command palette;
 * - usePendingPush() for every other programmatic navigation (action-sheet
 *   items, tab strips, "done" redirects after a client-side save, a
 *   notification row whose sheet closes as it navigates).
 *
 * It can't stick: every source removes itself when its pending flag drops or
 * it unmounts, and each one also expires on its own after MAX_PENDING_MS.
 */

/** A source that never settles (a dropped request) stops counting after this. */
const MAX_PENDING_MS = 15_000;

const sources = new Set<symbol>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const isPending = () => sources.size > 0;
const notPending = () => false;

/** Count a navigation as pending while `active` is true. */
export function useNavPending(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const token = Symbol("nav");
    sources.add(token);
    emit();
    const expire = window.setTimeout(() => {
      if (sources.delete(token)) emit();
    }, MAX_PENDING_MS);
    return () => {
      window.clearTimeout(expire);
      if (sources.delete(token)) emit();
    };
  }, [active]);
}

/**
 * `router.push` that lights the progress bar until the next screen is ready.
 * The push runs in a transition, so its pending flag lasts until the new
 * route has rendered; the hook's owner must stay mounted for that time (a
 * row that opens an action sheet does; the sheet itself doesn't).
 */
export function usePendingPush() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useNavPending(pending);
  return useCallback(
    (href: string) => startTransition(() => router.push(href)),
    [router],
  );
}

/**
 * A plain primary click with no modifier keys: the kind a <Link> handles by
 * navigating in place (a ⌘/ctrl/shift click opens a tab or window instead).
 */
export function isPlainClick(event: React.MouseEvent) {
  return (
    event.button === 0 &&
    !event.defaultPrevented &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/**
 * Put inside a <Link> (anywhere in its children). Renders nothing; lights the
 * shell's progress bar while that link's navigation is pending. A prefetched
 * route never goes pending, so instant navigations show nothing.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  useNavPending(pending);
  return null;
}

/**
 * Thin indeterminate bar pinned to the very top of the screen, shown only
 * while a navigation is pending, and only once it has taken longer than a
 * blink (a 120ms delayed fade-in, so a fast switch shows nothing).
 *
 * Fixed, below the status bar / notch (safe-area aware). The sweep is a
 * transform (translateX) from the inline-start edge, mirrored in RTL; under prefers-reduced-motion it is
 * a static partial bar. Keyframes live here because it's the only user.
 */
export function RouteProgress({ color }: { color?: string }) {
  const active = useSyncExternalStore(subscribe, isPending, notPending);
  if (!active) return null;
  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="route-progress pointer-events-none fixed inset-x-0 z-[60] h-0.5 overflow-hidden"
      style={{ top: "env(safe-area-inset-top, 0px)" }}
    >
      <style>{`
        @keyframes route-progress-in { from { opacity: 0; } to { opacity: 1; } }
        @keyframes route-progress-sweep {
          from { transform: translateX(-100%); }
          to { transform: translateX(250%); }
        }
        .route-progress { animation: route-progress-in 160ms ease-out 120ms backwards; }
        @keyframes route-progress-sweep-rtl {
          from { transform: translateX(100%); }
          to { transform: translateX(-250%); }
        }
        .route-progress-bar { animation: route-progress-sweep 1.1s var(--ease-mac, ease-in-out) infinite; }
        [dir="rtl"] .route-progress-bar { animation-name: route-progress-sweep-rtl; }
        @media (prefers-reduced-motion: reduce) {
          .route-progress-bar { animation: none; transform: none; }
        }
      `}</style>
      <span
        className="route-progress-bar absolute inset-y-0 start-0 w-2/5 rounded-full"
        style={{ backgroundColor: color ?? CURRENT_ACCENT }}
      />
    </div>
  );
}
