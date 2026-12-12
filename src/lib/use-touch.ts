"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(hover: none)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * True on devices whose primary input can't hover (phones, tablets) — the same
 * query as Tailwind's `touch:` variant, so JS and CSS never disagree.
 *
 * SSR-safe: the server snapshot is `false`, so the first client render matches
 * the server HTML and React re-renders with the real answer after hydration.
 */
export function useIsTouch(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false
  );
}

/** Non-hook form for event handlers. False on the server. */
export function isTouchDevice(): boolean {
  return typeof window !== "undefined" && window.matchMedia(QUERY).matches;
}
