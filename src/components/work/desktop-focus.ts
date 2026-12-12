"use client";

import { useEffect, useRef } from "react";
import { isTouchDevice } from "@/lib/use-touch";

/**
 * `autoFocus`, desktop only. Put the returned ref on the field: it is focused
 * once after mount when the device can hover, and left alone on touch, where
 * focusing would throw the keyboard up before the person asked for it.
 *
 * An effect rather than `autoFocus={!isTouchDevice()}` so the server HTML and
 * the first client render stay identical (no hydration mismatch).
 */
export function useDesktopFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!isTouchDevice()) ref.current?.focus();
  }, []);
  return ref;
}
