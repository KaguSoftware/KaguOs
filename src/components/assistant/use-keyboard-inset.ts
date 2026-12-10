"use client";

import { useEffect, type RefObject } from "react";

/**
 * Keeps a bottom-pinned composer attached to the phone's software keyboard.
 *
 * iOS (Safari, the installed PWA and the app's WKWebView) ignores
 * `interactive-widget=resizes-content`: the keyboard only shrinks the VISUAL
 * viewport, so `sticky bottom-0` keeps sitting at the bottom of the layout
 * viewport, behind the keyboard, until WebKit scrolls the field into view a beat
 * later. This hook writes the keyboard's height to `--kb` on the container, and
 * the composer pins to `bottom: var(--kb)` instead.
 *
 * WebKit only reports the new viewport once the keyboard has finished sliding,
 * which is exactly the lag this removes. So on focus the composer moves straight
 * away to the height the keyboard had last time (remembered per device), in step
 * with the keyboard's own animation, and the measurement corrects it when it
 * lands. On blur it drops back the same way.
 *
 * Where the layout viewport does resize with the keyboard (Android), the
 * measured inset is always 0, nothing is remembered, and this does nothing.
 */

const STORAGE_KEY = "kagu.keyboard-inset";
/** Smaller gaps are browser chrome or a hardware keyboard's accessory bar, not a keyboard. */
const MIN_KEYBOARD = 80;
/** Longer than the keyboard's slide, after which the measurement is the truth. */
const SETTLE_MS = 700;
/** How close to the end of the page counts as "reading the latest message". */
const NEAR_BOTTOM = 160;

export type ViewportBox = {
  /** Layout viewport height (`window.innerHeight`). */
  layoutHeight: number;
  /** Visual viewport height, offset inside the layout viewport, and pinch-zoom scale. */
  height: number;
  offsetTop: number;
  scale: number;
};

/** How much of the bottom of the layout viewport the keyboard covers, in CSS px. */
export function keyboardInset({ layoutHeight, height, offsetTop, scale }: ViewportBox): number {
  // Pinch-zoom shrinks the visual viewport too; that is not a keyboard.
  if (Math.abs(scale - 1) > 0.01) return 0;
  const inset = Math.round(layoutHeight - height - offsetTop);
  return inset >= MIN_KEYBOARD ? inset : 0;
}

function remembered(): number {
  try {
    const n = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(n) && n >= MIN_KEYBOARD && n < 1000 ? n : 0;
  } catch {
    return 0;
  }
}

function remember(inset: number) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(inset));
  } catch {
    /* private mode: just measure every time */
  }
}

/**
 * `container` gets `--kb` (keyboard height) and `--kb-safe` (0px while the
 * keyboard is up, so the home-indicator padding doesn't leave a gap above it).
 * Focus inside `field` is what counts as "the keyboard is coming".
 */
export function useKeyboardInset(container: RefObject<HTMLElement | null>, field: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport;
    const box = container.current;
    const input = field.current;
    if (!vv || !box || !input) return;

    let current = 0;
    /** While set, a guess is on screen and measurements that contradict it are early, not wrong. */
    let expecting: "open" | "closed" | null = null;
    let settle: number | undefined;

    function measure(): number {
      return keyboardInset({ layoutHeight: window.innerHeight, height: vv!.height, offsetTop: vv!.offsetTop, scale: vv!.scale });
    }

    function apply(inset: number) {
      if (inset === current) return;
      const doc = document.documentElement;
      const nearBottom = doc.scrollHeight - (window.scrollY + window.innerHeight) < NEAR_BOTTOM;
      const delta = inset - current;
      current = inset;
      if (inset > 0) {
        box!.style.setProperty("--kb", `${inset}px`);
        box!.style.setProperty("--kb-safe", "0px");
        // The page just grew by the keyboard's height below the composer: follow it,
        // so the latest message stays in view instead of sliding under the keyboard.
        if (nearBottom && delta > 0) {
          const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          window.scrollBy({ top: delta, behavior: smooth ? "smooth" : "auto" });
        }
      } else {
        box!.style.removeProperty("--kb");
        box!.style.removeProperty("--kb-safe");
      }
    }

    function sync() {
      const inset = measure();
      if (expecting === "open" && inset === 0) return;
      if (expecting === "closed" && inset > 0) return;
      if (inset > 0) remember(inset);
      apply(inset);
    }

    function expect(state: "open" | "closed") {
      expecting = state;
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        expecting = null;
        sync();
      }, SETTLE_MS);
    }

    function onFocus() {
      const guess = remembered();
      // Nothing remembered: first time on this device, or a browser where the
      // keyboard resizes the page itself. Leave it to the measurement.
      if (!guess || current > 0) return;
      expect("open");
      apply(guess);
    }

    function onBlur() {
      if (current === 0) return;
      expect("closed");
      apply(0);
    }

    input.addEventListener("focusin", onFocus);
    input.addEventListener("focusout", onBlur);
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    sync();

    return () => {
      window.clearTimeout(settle);
      input.removeEventListener("focusin", onFocus);
      input.removeEventListener("focusout", onBlur);
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      box.style.removeProperty("--kb");
      box.style.removeProperty("--kb-safe");
    };
  }, [container, field]);
}
