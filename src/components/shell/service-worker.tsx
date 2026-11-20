"use client";

import { useEffect } from "react";

/**
 * Registers public/sw.js, which only swaps in an offline page when a full page
 * load fails (see the comment there for why it caches nothing else).
 *
 * Production only: in `next dev` a service worker outlives restarts and makes
 * "why is this page stale" debugging miserable for no benefit.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // Not fatal: the app works exactly as before without it.
      });
  }, []);
  return null;
}
