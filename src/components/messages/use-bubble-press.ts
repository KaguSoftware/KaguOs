"use client";

import { useEffect, useRef, type RefObject } from "react";
import { haptic } from "@/lib/native-bridge";

/** How long a finger has to rest on a bubble before its menu opens. */
const HOLD_MS = 450;
/** Show the "being held" squeeze only once a touch is clearly not a quick tap
    or the start of a scroll. */
const PRESSING_AFTER_MS = 140;
/** Movement past this many px means the finger is scrolling, not holding. */
const SLOP_PX = 10;

/**
 * Long-press and tap on chat bubbles, for touch only.
 *
 * Any element inside `listRef` with `data-press="<message id>"` takes part.
 * One set of native listeners on the scroller handles every bubble (event
 * delegation), so a thread of hundreds of lines doesn't carry hundreds of
 * handlers, and the handlers never re-bind when the list re-renders.
 *
 * - Hold still for HOLD_MS: a light haptic, then `onLongPress(id)`. The click
 *   the browser sends when the finger lifts is swallowed, so a held quote card,
 *   link or image doesn't also open.
 * - Move past SLOP_PX, start scrolling (pointercancel / scroll) or lift early:
 *   nothing happens. Scrolling always wins.
 * - A plain tap on the bubble itself (not on a link or button inside it):
 *   `onTap(id)`.
 * - The OS context menu (Android's long-press menu, iOS's link callout) is
 *   suppressed for touch on bubbles; a mouse right-click is left alone.
 *
 * While a finger is held, the element gets `data-pressing`, which the bubble
 * styles as a slight squeeze so the hold reads as "something is about to
 * happen". Mouse and pen input are ignored: desktop has the ⋯ button.
 */
export function useBubblePress(
  listRef: RefObject<HTMLElement | null>,
  {
    onLongPress,
    onTap,
  }: {
    onLongPress: (id: string) => void;
    onTap?: (id: string) => void;
  }
) {
  // Latest callbacks without re-binding the listeners.
  const longRef = useRef(onLongPress);
  const tapRef = useRef(onTap);
  useEffect(() => {
    longRef.current = onLongPress;
    tapRef.current = onTap;
  }, [onLongPress, onTap]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    let target: HTMLElement | null = null;
    let startX = 0;
    let startY = 0;
    let holdTimer: number | undefined;
    let pressTimer: number | undefined;
    // The click that follows a completed long-press must not reach anything.
    // By the time the finger lifts the sheet is already open, and that click
    // would land on whatever is now under it: the backdrop (closing the sheet
    // it just opened) or one of its rows. So it is swallowed at the document,
    // and only until shortly after that finger lifts.
    let armed = false;
    let disarmTimer: number | undefined;
    let lastWasTouch = false;

    function disarm() {
      armed = false;
      window.clearTimeout(disarmTimer);
    }
    function disarmSoon() {
      if (!armed) return;
      window.clearTimeout(disarmTimer);
      // The click follows pointerup within a frame or two; some iOS versions
      // send none at all after a long hold, so don't wait for it forever.
      disarmTimer = window.setTimeout(disarm, 400);
    }
    function swallow(e: MouseEvent) {
      if (!armed) return;
      disarm();
      e.preventDefault();
      e.stopPropagation();
    }

    function clear() {
      window.clearTimeout(holdTimer);
      window.clearTimeout(pressTimer);
      target?.removeAttribute("data-pressing");
      target = null;
    }

    function onPointerDown(e: PointerEvent) {
      lastWasTouch = e.pointerType === "touch";
      if (!lastWasTouch || !e.isPrimary) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>("[data-press]");
      if (!el || !list!.contains(el)) return;
      clear();
      target = el;
      startX = e.clientX;
      startY = e.clientY;
      pressTimer = window.setTimeout(() => {
        target?.setAttribute("data-pressing", "");
      }, PRESSING_AFTER_MS);
      holdTimer = window.setTimeout(() => {
        const id = target?.dataset.press;
        clear();
        if (!id) return;
        armed = true;
        window.getSelection()?.removeAllRanges();
        haptic("light");
        longRef.current(id);
      }, HOLD_MS);
    }

    function onPointerMove(e: PointerEvent) {
      if (!target) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > SLOP_PX) clear();
    }

    function onTapClick(e: MouseEvent) {
      if (!lastWasTouch || !tapRef.current) return;
      const el = e.target as Element | null;
      // A tap on something that already does a thing keeps doing only that.
      if (el?.closest("a, button, input, textarea, [role=button]")) return;
      const bubble = el?.closest<HTMLElement>("[data-press]");
      if (bubble?.dataset.press && list!.contains(bubble)) tapRef.current(bubble.dataset.press);
    }

    function onContextMenu(e: Event) {
      if (!lastWasTouch) return;
      if ((e.target as Element | null)?.closest("[data-press]")) e.preventDefault();
    }

    list.addEventListener("pointerdown", onPointerDown, { passive: true });
    list.addEventListener("pointermove", onPointerMove, { passive: true });
    list.addEventListener("pointerup", clear, { passive: true });
    list.addEventListener("pointercancel", clear, { passive: true });
    list.addEventListener("scroll", clear, { passive: true });
    list.addEventListener("click", onTapClick);
    list.addEventListener("contextmenu", onContextMenu);
    // Capture at the document: runs before React's own click dispatch (at the
    // root) and before anything in a portalled sheet, so stopping it here stops
    // onClick handlers and link navigation alike.
    document.addEventListener("click", swallow, true);
    document.addEventListener("pointerup", disarmSoon, true);
    document.addEventListener("pointercancel", disarmSoon, true);
    return () => {
      clear();
      disarm();
      document.removeEventListener("click", swallow, true);
      document.removeEventListener("pointerup", disarmSoon, true);
      document.removeEventListener("pointercancel", disarmSoon, true);
      list.removeEventListener("pointerdown", onPointerDown);
      list.removeEventListener("pointermove", onPointerMove);
      list.removeEventListener("pointerup", clear);
      list.removeEventListener("pointercancel", clear);
      list.removeEventListener("scroll", clear);
      list.removeEventListener("click", onTapClick);
      list.removeEventListener("contextmenu", onContextMenu);
    };
  }, [listRef]);
}
