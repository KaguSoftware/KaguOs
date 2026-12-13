"use client";

import { useEffect, useRef, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { haptic, isNativeApp } from "@/lib/native-bridge";

/** Raw finger travel (px) that arms the refresh. */
const THRESHOLD = 90;
/** Furthest the indicator travels (px); the pull is damped toward it. */
const MAX_TRAVEL = 64;
/** Where the indicator rests while a refresh runs (px below its home). */
const HOLD = 40;
/** Finger travel before the gesture is classified as a pull or something else. */
const SLOP = 8;
/** A refresh shows for at least this long (no flash), and at most this long. */
const MIN_SHOW_MS = 700;
const MAX_SHOW_MS = 6000;

/**
 * The first app build whose WebView has its own pull-to-refresh and bounce
 * turned off (mobile/App.tsx, native shell 1.2.0). Older builds still reload
 * the whole WebView on a pull, so ours would run on top of a full reload.
 */
const NATIVE_MIN_VERSION: readonly [number, number, number] = [1, 2, 0];

/** `KaguOsApp/x.y.z` in the user agent is at least NATIVE_MIN_VERSION. Parsed
    the same way as liveTalkSupport (lib/assistant/live-talk.ts). */
function nativeShellOwnsPull(userAgent: string): boolean {
  const app = /KaguOsApp\/(\d+)\.(\d+)\.(\d+)/.exec(userAgent);
  if (!app) return false;
  const version = [Number(app[1]), Number(app[2]), Number(app[3])];
  const [major, minor, patch] = NATIVE_MIN_VERSION;
  return version[0] !== major
    ? version[0] > major
    : version[1] !== minor
      ? version[1] > minor
      : version[2] >= patch;
}

/** The window the app has no native pull for: the app shell (1.2.0 and later)
    or an installed PWA. */
function isAppLike(): boolean {
  if (isNativeApp()) return nativeShellOwnsPull(navigator.userAgent);
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** True if a scroller between `el` and the page is scrolled down, so the drag belongs to it. */
function scrollerBlocks(el: Element | null): boolean {
  for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
    const s = getComputedStyle(n);
    const y = /(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight;
    if (y && n.scrollTop > 0) return true;
  }
  return false;
}

/**
 * Pull down from the top of the page to refresh its data, the way a native app
 * does. Calls `router.refresh()` (a soft refresh of server data: no reload, no
 * blank flash, scroll position and client state kept).
 *
 * Only in the native app or an installed PWA, where the browser's own pull to
 * refresh is absent. In a normal tab it attaches nothing. The native shell turns
 * its own pull-to-refresh off (mobile/App.tsx) because that one reloads the
 * whole WebView; builds before 1.2.0 still have it, so there this stays off.
 *
 * It stays out of the way when the touch starts inside a sheet or dialog
 * (`[role="dialog"]`, `[data-sheet-no-drag]`), inside an inner scroller that is
 * not at its top, on a mostly horizontal drag (strips, swipes), while the keyboard is open or
 * text is selected, and on the Messages routes, where the page never scrolls.
 *
 * All listeners are passive. The gesture writes transform/opacity straight to
 * the indicator, so nothing re-renders while the finger moves.
 */
export function PullToRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const host = useRef<HTMLDivElement>(null);
  const spinner = useRef<SVGSVGElement>(null);
  /** Lets the pending-state effect tell the gesture effect a refresh settled. */
  const settle = useRef<(() => void) | null>(null);
  const sawPending = useRef(false);

  const onMessages = pathname === "/messages" || pathname.startsWith("/messages/");

  useEffect(() => {
    if (!isPending) {
      if (sawPending.current) {
        sawPending.current = false;
        settle.current?.();
      }
    } else {
      sawPending.current = true;
    }
  }, [isPending]);

  useEffect(() => {
    const el = host.current;
    const arc = spinner.current;
    if (!el || !arc || onMessages || !isAppLike()) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    type Mode = "idle" | "tracking" | "pulling" | "refreshing";
    let mode: Mode = "idle";
    let startX = 0;
    let startY = 0;
    let armed = false;
    let minDone = false;
    let spin: Animation | null = null;
    const timers: number[] = [];

    /** Indicator at `offset` px of travel, `progress` 0..1 of the way to armed. */
    const draw = (offset: number, progress: number, animate: boolean) => {
      el.style.transition = animate
        ? reduce.matches
          ? "opacity 120ms linear"
          : "transform 220ms cubic-bezier(0.32, 0.72, 0, 1), opacity 160ms linear"
        : "none";
      const y = reduce.matches ? 0 : offset - MAX_TRAVEL / 2;
      el.style.transform = `translate3d(-50%, ${y}px, 0) scale(${0.7 + 0.3 * progress})`;
      el.style.opacity = String(progress);
      if (!spin) arc.style.transform = `rotate(${progress * 270}deg)`;
    };

    const hide = () => {
      spin?.cancel();
      spin = null;
      timers.splice(0).forEach(window.clearTimeout);
      mode = "idle";
      armed = false;
      draw(0, 0, true);
    };

    const tryFinish = () => {
      if (mode !== "refreshing" || !minDone) return;
      // Wait for the transition unless it never started (nothing to wait for).
      if (sawPending.current) return;
      hide();
    };
    settle.current = () => {
      if (mode === "refreshing") tryFinish();
    };

    const refresh = () => {
      mode = "refreshing";
      minDone = false;
      draw(HOLD, 1, true);
      if (!reduce.matches) {
        spin = arc.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], {
          duration: 800,
          iterations: Infinity,
        });
      }
      timers.push(
        window.setTimeout(() => {
          minDone = true;
          tryFinish();
        }, MIN_SHOW_MS),
        window.setTimeout(hide, MAX_SHOW_MS),
      );
      startTransition(() => router.refresh());
    };

    const scrollTop = () => document.scrollingElement?.scrollTop ?? window.scrollY;

    const onStart = (e: TouchEvent) => {
      mode = mode === "refreshing" ? mode : "idle";
      if (mode !== "idle" || e.touches.length !== 1) return;
      const target = e.target instanceof Element ? e.target : null;
      if (
        scrollTop() > 0 ||
        document.documentElement.hasAttribute("data-kb-open") ||
        getComputedStyle(document.body).position === "fixed" || // a sheet has the body locked
        target?.closest('[role="dialog"], [data-sheet-no-drag]') ||
        scrollerBlocks(target) ||
        !window.getSelection()?.isCollapsed
      )
        return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      armed = false;
      mode = "tracking";
    };

    const onMove = (e: TouchEvent) => {
      if (mode !== "tracking" && mode !== "pulling") return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (mode === "tracking") {
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        // Up, mostly sideways (a swipe in a strip, the back gesture), or the
        // page moved: not ours.
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || scrollTop() > 0) {
          mode = "idle";
          return;
        }
        mode = "pulling";
      }
      if (scrollTop() > 0 || dy <= 0) {
        hide();
        return;
      }
      // Damped: the first pixels follow the finger closely, then it tightens.
      const offset = MAX_TRAVEL * (1 - Math.exp(-dy / 140));
      const progress = Math.min(1, dy / THRESHOLD);
      if (!armed && dy >= THRESHOLD) {
        armed = true;
        haptic("light");
      } else if (armed && dy < THRESHOLD) {
        armed = false;
      }
      draw(offset, progress, false);
    };

    const onEnd = () => {
      if (mode === "tracking") mode = "idle";
      if (mode !== "pulling") return;
      if (armed) refresh();
      else hide();
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
      settle.current = null;
      spin?.cancel();
      timers.forEach(window.clearTimeout);
      // Back to the resting, invisible state: leaving mid-refresh (e.g. for
      // Messages, where this effect detaches) must not freeze the indicator
      // on screen with the inline opacity/transform it had.
      el.style.transition = "none";
      el.style.opacity = "0";
      el.style.transform = "translate3d(-50%, -32px, 0) scale(0.7)";
      arc.style.transform = "";
    };
  }, [onMessages, router]);

  // Just under the phone's bars (the nav bar var, or the safe-area top where the
  // page has none, as in the client portal), centred. z-[15]: under the nav bar
  // (z-20) so a pull never draws over it. Only ever transform and opacity move.
  return (
    <div
      ref={host}
      aria-hidden="true"
      className="pointer-events-none fixed left-1/2 z-[15] flex size-8 items-center justify-center rounded-full border border-line-strong bg-raised text-primary-dim shadow-sm"
      style={{
        top: "calc(var(--navbar-h, env(safe-area-inset-top, 0px)) + var(--switcher-h, 0px) + 8px)",
        opacity: 0,
        transform: "translate3d(-50%, -32px, 0) scale(0.7)",
        willChange: "transform, opacity",
      }}
    >
      <svg ref={spinner} width="16" height="16" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeDasharray="28 10" />
      </svg>
    </div>
  );
}
