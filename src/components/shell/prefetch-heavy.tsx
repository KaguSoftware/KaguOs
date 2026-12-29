"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { warmRoute } from "@/lib/warm-routes";

/**
 * After the dashboard paints, quietly warm the client cache for the
 * data-heavy sections (Finance charts, the Debug board) so switching to them
 * is instant. Lighter sections rely on Next's default hover/viewport
 * prefetch. Only routes the user can actually reach are passed in.
 *
 * Runs once, deferred to idle so it never competes with the first paint.
 */
export function PrefetchHeavy({ routes }: { routes: string[] }) {
  const router = useRouter();
  // The server sends a new array on every refresh. Compare the routes, not the
  // array, or each live update downloads every one of these pages again.
  const key = routes.join(" ");

  useEffect(() => {
    if (!key) return;
    const warm = () => key.split(" ").forEach((r) => warmRoute(router, r));
    // Defer to idle; fall back to a short timeout where requestIdleCallback
    // isn't available (Safari).
    const ric = (
      window as unknown as {
        requestIdleCallback?: (cb: () => void) => number;
      }
    ).requestIdleCallback;
    if (ric) {
      const id = ric(warm);
      return () => {
        const cancel = (
          window as unknown as {
            cancelIdleCallback?: (id: number) => void;
          }
        ).cancelIdleCallback;
        cancel?.(id);
      };
    }
    const t = setTimeout(warm, 800);
    return () => clearTimeout(t);
  }, [key, router]);

  return null;
}
