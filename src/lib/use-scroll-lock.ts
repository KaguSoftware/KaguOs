"use client";

import { useLayoutEffect } from "react";

/**
 * Background scroll lock for overlays (sheets, dialogs, full-screen views).
 *
 * `overflow: hidden` on <body> is not a lock on iOS Safari: the page still
 * scrolls under a finger dragged across the overlay, and the rubber band shows
 * through. The only lock iOS honours is taking the body out of the flow:
 * `position: fixed`, shifted up by the current scroll offset so nothing moves,
 * then put back and scrolled to the same place when the lock is released.
 *
 * Details that matter:
 * - Re-entrant. A sheet opened from inside a sheet locks again; the body is
 *   only restored when the LAST lock releases (a module-level counter), so the
 *   outer sheet keeps its lock and the scroll position survives both.
 * - No layout shift on desktop. The body is pinned at its measured left edge
 *   and width, so it keeps exactly the box it had. `html` already reserves the
 *   scrollbar gutter (`scrollbar-gutter: stable` in globals.css), so the
 *   gutter stays where it was when the document stops overflowing.
 * - It follows the viewport. Rotating a phone (or resizing a window) with a
 *   sheet open re-measures the width against <html>, so the page behind
 *   doesn't stay at the old width.
 * - `position: fixed` chrome keeps working: a fixed body creates no containing
 *   block (no transform, no filter), so a fixed tab bar or toast still
 *   positions against the viewport.
 * - Restoring scrolls with `behavior: "instant"`, so a page with smooth
 *   scrolling doesn't visibly glide back to where it already was.
 *
 * Usage: `useScrollLock(open)` in any overlay component. Sheet already does it.
 */
export function useScrollLock(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    lock();
    return unlock;
  }, [active]);
}

let locks = 0;
let saved: {
  scrollX: number;
  scrollY: number;
  /** <html>'s client width minus the body's, at lock time (normally 0). */
  inset: number;
  style: Pick<
    CSSStyleDeclaration,
    "position" | "top" | "left" | "width" | "overflow"
  >;
} | null = null;

function lock() {
  locks += 1;
  if (locks > 1) return;

  const body = document.body;
  const { scrollX, scrollY } = window;
  const rect = body.getBoundingClientRect();
  saved = {
    scrollX,
    scrollY,
    inset: document.documentElement.clientWidth - rect.width,
    style: {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      width: body.style.width,
      overflow: body.style.overflow,
    },
  };

  body.style.position = "fixed";
  body.style.top = `${-scrollY}px`;
  // `rect.left` already includes any horizontal scroll (and sits under an RTL
  // gutter if the browser puts the scrollbar on the left), so the body lands
  // exactly where it was drawn.
  body.style.left = `${rect.left}px`;
  body.style.width = `${rect.width}px`;
  body.style.overflow = "hidden";
  window.addEventListener("resize", refit);
}

/** Keep the pinned body as wide as the viewport (minus any gutter) after a
    rotation or resize. <html> has no in-flow content while the body is
    fixed, so its client width is the viewport less the reserved gutter. */
function refit() {
  if (!saved) return;
  document.body.style.width = `${document.documentElement.clientWidth - saved.inset}px`;
}

function unlock() {
  locks = Math.max(0, locks - 1);
  if (locks > 0 || !saved) return;

  const body = document.body;
  const { scrollX, scrollY, style } = saved;
  saved = null;
  window.removeEventListener("resize", refit);
  body.style.position = style.position;
  body.style.top = style.top;
  body.style.left = style.left;
  body.style.width = style.width;
  body.style.overflow = style.overflow;
  window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
}
