"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * Which way a popover should open: down by default, up when there isn't room.
 *
 * Every popover in the app used to open downward unconditionally. On the LAST
 * row of a long list that puts the menu below the fold, so picking a value
 * meant scrolling after each click — the reason editing the bottom task on the
 * debug board was so tedious (Parsa, 2026-07-19).
 *
 * Measured in a layout effect, before paint, so the popover never renders in
 * the wrong place and jumps. `estimatedHeight` is used instead of the real
 * height because on the first pass the content hasn't been laid out yet; the
 * menus in this app are all capped (max-h-56 lists, a fixed-size calendar), so
 * a constant is both sufficient and stable.
 *
 * "Room" is the part of the window you can actually see: the visual viewport
 * (so an open on-screen keyboard counts as taken), minus the phone's fixed
 * bars (`--navbar-h` on top, `--tabbar-h` at the bottom, both 0px from md up,
 * where this measures exactly what it always did). On touch the shared
 * pickers open as bottom sheets instead and pass `open = false` here; the few
 * popovers still in use on phone benefit from the bar-aware maths.
 */
export function usePopoverSide(
  triggerRef: RefObject<HTMLElement | null>,
  open: boolean,
  estimatedHeight = 260
): "top" | "bottom" {
  const [side, setSide] = useState<"top" | "bottom">("bottom");

  useLayoutEffect(() => {
    if (!open) return;
    const el = triggerRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewTop = (vv?.offsetTop ?? 0) + cssLength("--navbar-h");
    const viewBottom =
      (vv ? vv.offsetTop + vv.height : window.innerHeight) - cssLength("--tabbar-h");
    const below = viewBottom - rect.bottom;
    const above = rect.top - viewTop;
    // Only flip when below genuinely can't hold it AND above is roomier —
    // otherwise a cramped viewport would flip-flop on every open.
    setSide(below < estimatedHeight && above > below ? "top" : "bottom");
  }, [open, triggerRef, estimatedHeight]);

  return side;
}

/**
 * A length custom property on <html>, in px. The shell writes these as calc()
 * with env() inside, which getPropertyValue hands back unresolved, so anything
 * that isn't already a plain px value is measured with a throwaway probe.
 */
function cssLength(name: string): number {
  const root = document.documentElement;
  const raw = getComputedStyle(root).getPropertyValue(name).trim();
  if (!raw) return 0;
  if (/^-?[\d.]+px$/.test(raw)) return parseFloat(raw);
  const probe = document.createElement("div");
  probe.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;height:var(${name})`;
  root.appendChild(probe);
  const px = probe.getBoundingClientRect().height;
  probe.remove();
  return px;
}
