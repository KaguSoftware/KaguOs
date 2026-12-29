"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { settleRoute, warmRoute } from "@/lib/warm-routes";

/** Long enough that a pointer passing over a link on its way elsewhere fetches nothing. */
const DWELL_MS = 30;

/** The page an in-app link opens, or null when there is nothing to fetch. */
function target(event: PointerEvent): string | null {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link?.href || link.target === "_blank" || link.hasAttribute("download")) return null;
  const url = new URL(link.href);
  const here = window.location;
  if (url.origin !== here.origin || url.pathname.startsWith("/api/")) return null;
  if (url.pathname === here.pathname && url.search === here.search) return null;
  return url.pathname + url.search;
}

/**
 * Fetches a page when the mouse rests on its link, so the click finds it ready
 * or already on its way. Most of a page's wait is the trip to the server, and
 * the pointer gives most of that time away. One listener covers every link in
 * the shell.
 *
 * Mouse only: a finger lands on a link to scroll as often as to open it, and
 * the phone's tabs are fetched ahead already (tab-bar.tsx, group-switcher.tsx).
 */
export function WarmLinks() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let waiting: string | null = null;
    const onOver = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const href = target(event);
      // Moving between the icon and the label of one link is still one link.
      if (href === waiting) return;
      clearTimeout(timer);
      waiting = href;
      if (href) timer = setTimeout(() => warmRoute(router, href), DWELL_MS);
    };
    document.addEventListener("pointerover", onOver, { passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", onOver);
    };
  }, [router]);

  useEffect(() => {
    settleRoute(router, search ? `${pathname}?${search}` : pathname);
  }, [router, pathname, search]);

  return null;
}
