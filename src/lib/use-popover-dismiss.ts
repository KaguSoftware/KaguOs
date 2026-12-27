"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** Active layers in opening order; only the last one answers Escape. */
const layers: object[] = [];

/**
 * Escape for the layer on top. Listens in the capture phase and consumes the
 * key, so whatever is underneath (a create overlay with a half-filled form, a
 * page shortcut) never sees the Escape that only meant "close this menu".
 */
export function useEscape(active: boolean, onEscape: () => void) {
  const latest = useRef(onEscape);
  useLayoutEffect(() => {
    latest.current = onEscape;
  });
  useEffect(() => {
    if (!active) return;
    const token = {};
    layers.push(token);
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || layers.at(-1) !== token) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current();
    }
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      layers.splice(layers.indexOf(token), 1);
    };
  }, [active]);
}

/**
 * The one dismissal contract for the pickers' desktop popovers: a press outside
 * `rootRef` closes, and so does Escape, which also puts focus back on the
 * trigger (what was focused inside the popover is about to unmount). Pass
 * `active = false` on touch: the sheets bring their own, and portal out of
 * rootRef, so every touch inside one would count as "outside".
 */
export function usePopoverDismiss(
  active: boolean,
  rootRef: RefObject<HTMLElement | null>,
  triggerRef: RefObject<HTMLElement | null>,
  onClose: () => void
) {
  const latest = useRef(onClose);
  useLayoutEffect(() => {
    latest.current = onClose;
  });

  useEffect(() => {
    if (!active) return;
    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) latest.current();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [active, rootRef]);

  useEscape(active, () => {
    // Focus already moved on to another field: leave it there.
    const now = document.activeElement;
    if (!now || now === document.body || rootRef.current?.contains(now)) {
      triggerRef.current?.focus({ preventScroll: true });
    }
    onClose();
  });
}
