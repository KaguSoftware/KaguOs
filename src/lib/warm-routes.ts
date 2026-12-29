import type { useRouter } from "next/navigation";
import { queueRefresh } from "@/lib/use-realtime-refresh";

/*
 * Whole pages fetched before they are asked for, so opening one is instant.
 *
 * The router keeps such a page for `staleTimes.static` (three minutes,
 * next.config.ts), much longer than a page someone visited (30 seconds). So the
 * time each was fetched is kept here: one that has aged still opens at once,
 * then refreshes itself.
 */

type Router = ReturnType<typeof useRouter>;

/** `staleTimes.static`: past this the router fetches again by itself. */
const KEPT_MS = 180_000;
/** `staleTimes.dynamic`: up to this age no page is refetched. */
const FRESH_MS = 30_000;

/** Path and query → when the page was fetched. */
const warmed = new Map<string, number>();

export function warmRoute(router: Router, href: string, now = Date.now()) {
  const at = warmed.get(href);
  // The router fetches nothing for a page it still holds, so its age stays.
  if (at === undefined || now - at >= KEPT_MS) warmed.set(href, now);
  router.prefetch(href, { kind: "full" });
}

/** The page at `href` is on screen: bring it up to date if it was fetched a while ago. */
export function settleRoute(router: Router, href: string, now = Date.now()) {
  const at = warmed.get(href);
  if (at === undefined || now - at < FRESH_MS) return;
  if (now - at >= KEPT_MS) {
    warmed.delete(href);
    return;
  }
  // A refresh drops everything the router holds.
  warmed.clear();
  queueRefresh(() => router.refresh(), false);
}
