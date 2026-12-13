"use client";

import { useEffect } from "react";

/** Where a page owns its own pinch (the lightbox stage). Left alone here. */
const OWN_PINCH = "[data-own-pinch]";

function ownsPinch(target: EventTarget | null) {
  return target instanceof Element && target.closest(OWN_PINCH) !== null;
}

/**
 * Page zoom off on touch devices, for browsers that ignore the CSS.
 *
 * Mounted once from the root layout, so it covers the team app, the client
 * portal, sign-in and the public pages. Renders nothing.
 *
 * `touch-action: pan-x pan-y` on <html> (globals.css) already stops pinch and
 * double-tap zoom where the browser honours it, and the native app's WebView
 * has zoom off itself. iOS Safari and home-screen web apps ignore the
 * viewport's `user-scalable=no`, and may still pinch the page, so this also:
 * - cancels Safari's own pinch events (gesturestart / gesturechange);
 * - cancels a touchmove with two or more fingers down (the pinch itself, for
 *   WebKit builds without gesture events). One-finger moves return at once,
 *   so scrolling is untouched;
 * - cancels ctrl+wheel (what a trackpad pinch sends).
 * Touch devices only, `(hover: none)` like the `touch:` variant: desktop
 * browser zoom (Cmd/Ctrl +, a trackpad pinch on a laptop) keeps working.
 * Inside a `data-own-pinch` element (the lightbox stage, which zooms the
 * image with its own pointer handlers) nothing is cancelled.
 *
 * iOS's system accessibility Zoom (Settings › Accessibility › Zoom) works at
 * the OS level, below the page, and is not affected.
 */
export function ZoomLock() {
  useEffect(() => {
    if (!window.matchMedia("(hover: none)").matches) return;

    const stopGesture = (event: Event) => {
      if (!ownsPinch(event.target)) event.preventDefault();
    };
    const stopPinchMove = (event: TouchEvent) => {
      if (event.touches.length < 2 || !event.cancelable) return;
      if (!ownsPinch(event.target)) event.preventDefault();
    };
    const stopZoomWheel = (event: WheelEvent) => {
      if (event.ctrlKey && !ownsPinch(event.target)) event.preventDefault();
    };

    const active = { passive: false } as const;
    document.addEventListener("gesturestart", stopGesture, active);
    document.addEventListener("gesturechange", stopGesture, active);
    document.addEventListener("touchmove", stopPinchMove, active);
    document.addEventListener("wheel", stopZoomWheel, active);
    return () => {
      document.removeEventListener("gesturestart", stopGesture);
      document.removeEventListener("gesturechange", stopGesture);
      document.removeEventListener("touchmove", stopPinchMove);
      document.removeEventListener("wheel", stopZoomWheel);
    };
  }, []);

  return null;
}
