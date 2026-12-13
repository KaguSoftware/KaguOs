"use client";

import { useEffect, type RefObject } from "react";
import { isNativeApp } from "@/lib/native-bridge";

/**
 * Keeps bottom-pinned composers attached to the phone's software keyboard.
 *
 * iOS (Safari, the installed PWA and the app's WKWebView) ignores
 * `interactive-widget=resizes-content`: the keyboard only shrinks the VISUAL
 * viewport, so `sticky bottom-0` keeps sitting at the bottom of the layout
 * viewport, behind the keyboard, until WebKit scrolls the field into view a beat
 * later. This hook writes the keyboard's height to `--kb`, and a composer pins
 * to `bottom: var(--kb)` (or a pane shrinks by it) instead.
 *
 * WebKit only reports the new viewport once the keyboard has finished sliding,
 * which is exactly the lag this removes. So on focus the composer moves straight
 * away to where the keyboard will be, in step with the keyboard's own animation,
 * and the measurement corrects it when it lands. On blur it drops back the same
 * way. "Where it will be" is the height it had last time on this device, or, the
 * first time on an iPhone, the standard iPhone keyboard height for that screen.
 *
 * Where the layout viewport does resize with the keyboard (Android), the
 * measured inset is always 0, nothing is remembered or guessed, and this does
 * nothing.
 *
 * ── One keyboard, one writer ───────────────────────────────────────────────
 *
 * The values live on `<html>` as well as on any container that asks for them,
 * because the live-talk field, sheets and the tab bar read them from outside
 * the composer's subtree. Every caller shares ONE module-level state machine
 * and ONE visualViewport subscription, ref-counted: the first caller attaches
 * the listeners, the last one detaches them and clears `<html>`. Two writers
 * would each hold their own idea of "current" and fight over the same property.
 *
 * Written on `document.documentElement` while any caller is mounted:
 * - `--kb`: the keyboard's height in px, `0px` while it is down.
 * - `--kb-safe`: `0px` while the keyboard is up, so the home-indicator padding
 *   doesn't leave a gap above it; REMOVED while it is down, so
 *   `var(--kb-safe, env(safe-area-inset-bottom))` falls back to the safe area.
 * - `data-kb-open` (empty value) while the keyboard is up, guessed or measured.
 *   The phone tab bar hides on `html[data-kb-open]`.
 * After the last caller unmounts all three are removed, so consumers always
 * read `var(--kb, 0px)`.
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

/**
 * The iPhone keyboard's height in portrait with the suggestions bar, in CSS px,
 * for the first open on a device (after that the measured height is used).
 * 0 means don't guess: not an iPhone, or landscape, where it varies too much.
 */
export function iphoneKeyboardGuess(userAgent: string, screenWidth: number, screenHeight: number, landscape: boolean): number {
  if (!/iPhone|iPod/.test(userAgent) || landscape) return 0;
  const [short, long] = screenWidth < screenHeight ? [screenWidth, screenHeight] : [screenHeight, screenWidth];
  // Home-button iPhones (SE): a shorter keyboard with nothing under it.
  if (long < 812) return 260;
  // Plus / Pro Max screens are a little taller.
  return short >= 428 ? 346 : 336;
}

/** Input types that raise the text keyboard. Date, time, colour, file etc. bring their own pickers. */
const TEXT_INPUT_TYPES = new Set(["text", "search", "email", "url", "tel", "password", "number"]);

/**
 * Does focusing this element bring up the on-screen keyboard? Any text field
 * does, wherever it is on the page: the keyboard covers the composer just the
 * same when the focus is in a draft card or a sheet's search box.
 */
function raisesKeyboard(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.inputMode === "none") return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return !el.readOnly && !el.disabled && TEXT_INPUT_TYPES.has(el.type);
  return el.isContentEditable;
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

// ── The shared state machine ──────────────────────────────────────────────

/** Mounted callers. Listeners exist exactly while this is above 0. */
let users = 0;
/** Elements that get their own copy of `--kb` / `--kb-safe` (the assistant chat root). */
const containers = new Set<HTMLElement>();
/** Focus inside these counts as "the keyboard is coming" even when it isn't a text field. */
const fields = new Set<HTMLElement>();
let current = 0;
/** While set, a guess is on screen and measurements that contradict it are early, not wrong. */
let expecting: "open" | "closed" | null = null;
let settle: number | undefined;
let blurCheck: number | undefined;

function writeContainer(box: HTMLElement, inset: number) {
  if (inset > 0) {
    box.style.setProperty("--kb", `${inset}px`);
    box.style.setProperty("--kb-safe", "0px");
  } else {
    box.style.removeProperty("--kb");
    box.style.removeProperty("--kb-safe");
  }
}

function writeRoot(inset: number) {
  const root = document.documentElement;
  root.style.setProperty("--kb", `${inset}px`);
  if (inset > 0) {
    root.style.setProperty("--kb-safe", "0px");
    root.setAttribute("data-kb-open", "");
  } else {
    root.style.removeProperty("--kb-safe");
    root.removeAttribute("data-kb-open");
  }
}

function clearRoot() {
  const root = document.documentElement;
  root.style.removeProperty("--kb");
  root.style.removeProperty("--kb-safe");
  root.removeAttribute("data-kb-open");
}

function measure(): number {
  const vv = window.visualViewport!;
  return keyboardInset({ layoutHeight: window.innerHeight, height: vv.height, offsetTop: vv.offsetTop, scale: vv.scale });
}

function apply(inset: number) {
  if (inset === current) return;
  const doc = document.documentElement;
  const nearBottom = doc.scrollHeight - (window.scrollY + window.innerHeight) < NEAR_BOTTOM;
  const delta = inset - current;
  current = inset;
  writeRoot(inset);
  for (const box of containers) writeContainer(box, inset);
  // A container pads itself by --kb (the assistant chat root), so the page just
  // grew by the keyboard's height below the composer: follow it, so the latest
  // message stays in view instead of sliding under the keyboard. Callers that
  // only read the global vars (a fixed-height pane with its own scroller) don't
  // grow the page, so there is nothing to follow.
  if (inset > 0 && containers.size > 0 && nearBottom && delta > 0) {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({ top: delta, behavior: smooth ? "smooth" : "auto" });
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

function counts(el: Element | null): boolean {
  if (!el) return false;
  if (raisesKeyboard(el)) return true;
  for (const f of fields) if (f.contains(el)) return true;
  return false;
}

function onFocus(e: FocusEvent) {
  const target = e.target as Element | null;
  if (!counts(target)) return;
  // Focus moved from one field to the next: the keyboard never went down.
  window.clearTimeout(blurCheck);
  // Safari and the home-screen app only raise the keyboard for a focus that
  // comes from the person's own gesture, so there a script focus outside one
  // (no transient user activation) gets no instant guess; if a keyboard does
  // come, the measurement shows it. The native app's WebView is set to raise
  // it for any focus (keyboardDisplayRequiresUserAction={false} in
  // mobile/App.tsx), so inside the app every focus gets the guess.
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  if (activation?.isActive === false && !isNativeApp()) return;
  // Decided a microtask later, still before the frame paints: an autoFocus
  // that a surface takes straight back on touch (create.tsx's
  // useNoAutoFocusOnTouch blurs it in the same commit) has lost focus by
  // then, so the composer never jumps up and back down for a frame. A real
  // tap's focus is still there and gets the guess in the same frame as before.
  queueMicrotask(() => {
    if (document.activeElement !== target || current > 0) return;
    const guess = remembered() || iphoneKeyboardGuess(navigator.userAgent, window.screen.width, window.screen.height, window.innerWidth > window.innerHeight);
    // No guess: a browser where the keyboard resizes the page itself, or an
    // unknown device's first time. Leave it to the measurement.
    if (!guess) return;
    expect("open");
    apply(guess);
  });
}

function onBlur(e: FocusEvent) {
  if (current === 0 || !counts(e.target as Element | null)) return;
  // focusout fires before the next field's focusin, and iOS keeps the keyboard
  // up between fields (the form bar's arrows, tapping the next input). Decide a
  // task later, once the new focus is known, so the composer doesn't drop and
  // jump back.
  window.clearTimeout(blurCheck);
  blurCheck = window.setTimeout(() => {
    if (current === 0 || counts(document.activeElement)) return;
    expect("closed");
    apply(0);
  }, 0);
}

function attach() {
  const vv = window.visualViewport!;
  document.addEventListener("focusin", onFocus);
  document.addEventListener("focusout", onBlur);
  vv.addEventListener("resize", sync);
  vv.addEventListener("scroll", sync);
  writeRoot(current);
  sync();
}

function detach() {
  const vv = window.visualViewport!;
  window.clearTimeout(settle);
  window.clearTimeout(blurCheck);
  document.removeEventListener("focusin", onFocus);
  document.removeEventListener("focusout", onBlur);
  vv.removeEventListener("resize", sync);
  vv.removeEventListener("scroll", sync);
  current = 0;
  expecting = null;
  clearRoot();
}

/** Join the shared subscription. Returns the leave function. */
function join(box: HTMLElement | null, field: HTMLElement | null): () => void {
  if (box) {
    containers.add(box);
    writeContainer(box, current);
  }
  if (field) fields.add(field);
  users += 1;
  if (users === 1) attach();
  return () => {
    if (box) {
      containers.delete(box);
      writeContainer(box, 0);
    }
    if (field) fields.delete(field);
    users -= 1;
    if (users === 0) detach();
  };
}

/**
 * `container` gets its own `--kb` (keyboard height) and `--kb-safe` (0px while
 * the keyboard is up), and is followed by a window scroll when the keyboard
 * opens, because it pads itself by `--kb`. Focus inside `field`, or in any text
 * field on the page, is what counts as "the keyboard is coming". The global
 * values on `<html>` (see the top of this file) are maintained as well.
 */
export function useKeyboardInset(container: RefObject<HTMLElement | null>, field: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = container.current;
    const input = field.current;
    if (!window.visualViewport || !box || !input) return;
    return join(box, input);
  }, [container, field]);
}

/**
 * Only keeps `--kb`, `--kb-safe` and `data-kb-open` on `<html>` up to date, for
 * layouts that size themselves with `var(--kb, 0px)` (the Messages pane, the
 * live-talk field, sheets, the tab bar). Safe to mount from any number of
 * components at once.
 */
export function useGlobalKeyboardInset() {
  useEffect(() => {
    if (!window.visualViewport) return;
    return join(null, null);
  }, []);
}
