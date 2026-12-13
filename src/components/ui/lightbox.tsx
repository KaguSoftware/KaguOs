"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { X } from "lucide-react";
import { useScrollLock } from "@/lib/use-scroll-lock";

/**
 * Full-screen image preview.
 *
 * This exists because there were TWO of it — `debug/task-images.tsx` and
 * `messages/thread.tsx` carried near-identical copies, so both carried the same
 * four defects:
 *
 *  - `aria-modal="true"` with no focus ever moved into the dialog, so a keyboard
 *    user's focus stayed behind it on the page underneath.
 *  - No focus trap, and no focus restored to the thumbnail on close.
 *  - No close button — Escape was the only exit, undiscoverable and unavailable
 *    to anyone driving by touch.
 *  - The dismiss handler sat on the same element as the image, so clicking the
 *    picture you had just opened closed it again.
 *
 * TOUCH. Page zoom is off app-wide (`touch-action` + shell/zoom-lock.tsx), so this is the
 * one place a picture can be looked at closely, Photos-style:
 *  - pinch to zoom (1×–4×) around the fingers, and pan while zoomed;
 *  - double-tap the image to zoom in at that spot, or back out;
 *  - swipe down to close while not zoomed;
 *  - a 44px close button clear of the notch.
 * The stage is `touch-action: none`, so the browser leaves every gesture to
 * the handlers below, which only ever write `transform` (and the backdrop's
 * `opacity`) straight to the DOM: no re-render and no layout per frame. Mouse
 * input is untouched: click outside the image or press Escape, as before.
 * Reduced motion drops the settle and dismiss animations; the image just
 * lands where the gesture put it.
 *
 * It portals to <body>, so a transformed or filtered ancestor (a sheet, the
 * nav bar) can never trap it, and sits at z-[57]: above sheets (z-55) and the
 * desktop toasts (z-56), below the daily intro (z-60).
 *
 * `url` must be signed at CLICK by the caller, never during render — see
 * `ui/signed-file-link.tsx` for why.
 */
export function Lightbox({
  url,
  width,
  height,
  alt = "",
  onClose,
}: {
  url: string;
  width: number | null;
  height: number | null;
  /** Empty is right for an image with no caption; pass one when it's known. */
  alt?: string;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreTo = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  // Zoomed in, or a touch gesture just ended: a click must not close.
  const holdClick = useRef(false);
  const zoomed = useRef(false);
  // The latest onClose for the gesture code, which binds once.
  const latestClose = useRef(onClose);
  useLayoutEffect(() => {
    latestClose.current = onClose;
  });

  useScrollLock(true);

  // Move focus in on open, and hand it back to whatever opened us on close —
  // otherwise the thumbnail's place in the tab order is lost.
  useEffect(() => {
    restoreTo.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => restoreTo.current?.focus?.({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      // The close button is the only focusable thing in here, so trapping is
      // just "keep it there" — but it does have to be trapped, or Tab walks
      // into the page behind an aria-modal dialog.
      if (e.key === "Tab") {
        e.preventDefault();
        closeRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // ── Touch gestures ──
  useEffect(() => {
    const stage = stageRef.current;
    const img = imageRef.current;
    if (!stage || !img) return;
    // Narrowed copies for the function declarations below (hoisted, so the
    // null checks above don't reach them).
    const box: HTMLDivElement = stage;
    const image: HTMLImageElement = img;
    const backdrop = backdropRef.current;

    const MAX = 4;
    const DOUBLE_TAP = 2.5;
    const view = { s: 1, x: 0, y: 0 };
    const pointers = new Map<number, { x: number; y: number }>();
    type Gesture =
      | { kind: "pinch"; s0: number; x0: number; y0: number; d0: number; mx: number; my: number }
      | { kind: "pan"; x0: number; y0: number; px: number; py: number }
      | { kind: "swipe"; px: number; py: number; lastY: number; lastT: number; v: number; dy: number; live: boolean };
    let gesture: Gesture | null = null;
    let tap: { x: number; y: number; t: number; moved: boolean; multi: boolean } | null = null;
    let lastTap: { x: number; y: number; t: number } | null = null;
    let closing: number | undefined;

    const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /** The image's centre at rest (transforms don't move offset boxes). */
    function centre() {
      return {
        cx: image.offsetLeft + image.offsetWidth / 2,
        cy: image.offsetTop + image.offsetHeight / 2,
      };
    }

    function write(animate: boolean) {
      image.style.transition =
        animate && !reduced() ? "transform 260ms var(--ease-mac)" : "none";
      image.style.transform =
        view.s === 1 && view.x === 0 && view.y === 0
          ? ""
          : `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.s})`;
      zoomed.current = view.s > 1.01;
    }

    /** Keep a zoomed image covering the screen (or centred on an axis it doesn't fill). */
    function clamp() {
      view.s = Math.min(MAX, Math.max(1, view.s));
      if (view.s <= 1.01) {
        view.s = 1;
        view.x = 0;
        view.y = 0;
        return;
      }
      const { cx, cy } = centre();
      const W = box.clientWidth;
      const H = box.clientHeight;
      const w = image.offsetWidth * view.s;
      const h = image.offsetHeight * view.s;
      view.x = w <= W ? 0 : Math.min(w / 2 - cx, Math.max(W - w / 2 - cx, view.x));
      view.y = h <= H ? 0 : Math.min(h / 2 - cy, Math.max(H - h / 2 - cy, view.y));
    }

    /** Scale to `s` keeping the image point under (fx, fy) where it is. */
    function zoomAt(s: number, fx: number, fy: number) {
      const { cx, cy } = centre();
      view.x = fx - cx - (s * (fx - cx - view.x)) / view.s;
      view.y = fy - cy - (s * (fy - cy - view.y)) / view.s;
      view.s = s;
    }

    function setBackdrop(opacity: number | null, animate = false) {
      if (!backdrop) return;
      backdrop.style.transition = animate && !reduced() ? "opacity 260ms var(--ease-mac)" : "none";
      backdrop.style.opacity = opacity === null ? "" : String(opacity);
    }

    function startPinch() {
      const [a, b] = [...pointers.values()];
      gesture = {
        kind: "pinch",
        s0: view.s,
        x0: view.x,
        y0: view.y,
        d0: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2,
      };
    }

    function startSingle(p: { x: number; y: number }, t: number) {
      gesture =
        view.s > 1.01
          ? { kind: "pan", x0: view.x, y0: view.y, px: p.x, py: p.y }
          : { kind: "swipe", px: p.x, py: p.y, lastY: p.y, lastT: t, v: 0, dy: 0, live: false };
    }

    function onDown(e: PointerEvent) {
      if (e.pointerType !== "touch" || closing !== undefined) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      image.style.willChange = "transform";
      if (pointers.size === 1) {
        holdClick.current = zoomed.current;
        tap = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false, multi: false };
        startSingle({ x: e.clientX, y: e.clientY }, e.timeStamp);
      } else if (pointers.size === 2) {
        if (tap) tap.multi = true;
        // A swipe that had started follows the fingers into the pinch.
        if (gesture?.kind === "swipe" && gesture.live) {
          view.y = 0;
          setBackdrop(null, true);
        }
        startPinch();
      }
    }

    function onMove(e: PointerEvent) {
      const p = pointers.get(e.pointerId);
      if (!p || !gesture) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap.moved = true;

      if (gesture.kind === "pinch" && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        // Past the limits the scale gives way slowly instead of stopping dead.
        let s = (gesture.s0 * d) / gesture.d0;
        if (s > MAX) s = MAX + (s - MAX) * 0.25;
        if (s < 1) s = 1 - (1 - s) * 0.4;
        // The image point that started under the fingers' midpoint follows
        // the midpoint: zoom and pan in one gesture.
        const { cx, cy } = centre();
        view.x = mx - cx - (s * (gesture.mx - cx - gesture.x0)) / gesture.s0;
        view.y = my - cy - (s * (gesture.my - cy - gesture.y0)) / gesture.s0;
        view.s = s;
        write(false);
      } else if (gesture.kind === "pan") {
        view.x = gesture.x0 + (e.clientX - gesture.px);
        view.y = gesture.y0 + (e.clientY - gesture.py);
        write(false);
      } else if (gesture.kind === "swipe") {
        const dy = e.clientY - gesture.py;
        const dx = e.clientX - gesture.px;
        if (!gesture.live) {
          // Wait for a clear, mostly vertical move before following.
          if (Math.hypot(dx, dy) < 8) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            gesture = null;
            return;
          }
          gesture.live = true;
        }
        const dt = e.timeStamp - gesture.lastT;
        if (dt > 0) gesture.v = gesture.v * 0.2 + ((e.clientY - gesture.lastY) / dt) * 0.8;
        gesture.lastY = e.clientY;
        gesture.lastT = e.timeStamp;
        // Down follows the finger; up is damped (it can't close that way).
        gesture.dy = dy > 0 ? dy : dy * 0.3;
        view.y = gesture.dy;
        write(false);
        setBackdrop(1 - Math.min(1, Math.max(0, gesture.dy) / (box.clientHeight * 0.6)));
      }
    }

    function dismiss() {
      holdClick.current = true;
      if (reduced()) {
        latestClose.current();
        return;
      }
      view.y = box.clientHeight;
      write(true);
      setBackdrop(0, true);
      closing = window.setTimeout(() => latestClose.current(), 200);
    }

    function onUp(e: PointerEvent) {
      if (!pointers.delete(e.pointerId)) return;
      const g = gesture;

      if (pointers.size === 1) {
        // One finger lifted out of a pinch: carry on as a pan with the other.
        const [rest] = [...pointers.values()];
        if (g?.kind === "pinch" && view.s > 1.01) startSingle(rest, e.timeStamp);
        else gesture = null;
        return;
      }
      if (pointers.size > 1) {
        startPinch();
        return;
      }

      gesture = null;
      image.style.willChange = "";

      if (g?.kind === "swipe" && g.live) {
        const v = e.timeStamp - g.lastT > 80 ? 0 : g.v;
        holdClick.current = true;
        if (g.dy > 110 || (v > 0.6 && g.dy > 20)) {
          dismiss();
        } else {
          view.y = 0;
          write(true);
          setBackdrop(null, true);
        }
        return;
      }

      // A pan that never moved is a tap on a zoomed image (it may be the
      // first half of a double-tap back out), so it falls through.
      const t = tap;
      tap = null;
      if (g?.kind === "pinch" || (g?.kind === "pan" && (!t || t.moved || t.multi))) {
        lastTap = null;
        holdClick.current = true;
        clamp();
        write(true);
        return;
      }

      // A tap. Two in quick succession on the image toggle the zoom.
      if (!t || t.moved || t.multi || e.timeStamp - t.t > 300) {
        lastTap = null;
        return;
      }
      const onImage = e.target === image;
      if (
        onImage &&
        lastTap &&
        e.timeStamp - lastTap.t < 300 &&
        Math.hypot(t.x - lastTap.x, t.y - lastTap.y) < 30
      ) {
        lastTap = null;
        holdClick.current = true;
        if (view.s > 1.01) {
          view.s = 1;
          view.x = 0;
          view.y = 0;
        } else {
          zoomAt(DOUBLE_TAP, t.x, t.y);
          clamp();
        }
        write(true);
        return;
      }
      lastTap = onImage ? { x: t.x, y: t.y, t: e.timeStamp } : null;
    }

    function onCancel(e: PointerEvent) {
      if (!pointers.delete(e.pointerId) || pointers.size > 0) return;
      gesture = null;
      tap = null;
      image.style.willChange = "";
      clamp();
      write(true);
      setBackdrop(null, true);
    }

    // Older iOS Safari still pinch-zooms the page on its own gesture events
    // when the viewport says not to; `touch-action: none` covers the rest.
    const stopGesture = (e: Event) => e.preventDefault();

    stage.addEventListener("pointerdown", onDown);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerup", onUp);
    stage.addEventListener("pointercancel", onCancel);
    stage.addEventListener("gesturestart", stopGesture);
    return () => {
      window.clearTimeout(closing);
      stage.removeEventListener("pointerdown", onDown);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerup", onUp);
      stage.removeEventListener("pointercancel", onCancel);
      stage.removeEventListener("gesturestart", stopGesture);
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={stageRef}
      // Its own pinch: the app-wide zoom lock (shell/zoom-lock.tsx) leaves
      // gestures that start in here alone.
      data-own-pinch
      role="dialog"
      aria-modal="true"
      aria-label="Image preview"
      // Backdrop only. The image below stops its own clicks, so opening a
      // picture and then looking at it no longer dismisses it. After a touch
      // gesture, or while zoomed in, a stray click doesn't close it either.
      onClick={() => {
        if (holdClick.current || zoomed.current) {
          holdClick.current = false;
          return;
        }
        onClose();
      }}
      className="fixed inset-0 z-[57] grid touch-none animate-overlay-in place-items-center overflow-hidden p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(1.5rem,env(safe-area-inset-top))] max-md:pl-[env(safe-area-inset-left)] max-md:pr-[env(safe-area-inset-right)]"
    >
      <div ref={backdropRef} aria-hidden className="absolute inset-0 bg-black/80" />
      <Image
        ref={imageRef}
        src={url}
        alt={alt}
        width={width ?? 1200}
        height={height ?? 800}
        unoptimized
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-full w-auto max-w-full rounded-lg object-contain max-md:rounded-none"
      />
      <button
        ref={closeRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close image preview"
        className="chrome pressable absolute end-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] grid size-9 place-items-center rounded-md border border-line-strong bg-surface/90 text-muted backdrop-blur-md transition-colors duration-150 hover:text-ink touch:end-[max(0.5rem,env(safe-area-inset-right))] touch:top-[max(0.5rem,env(safe-area-inset-top))] touch:size-11 touch:rounded-full touch:text-ink"
      >
        <X className="size-4 touch:size-5" aria-hidden />
      </button>
    </div>,
    document.body
  );
}
