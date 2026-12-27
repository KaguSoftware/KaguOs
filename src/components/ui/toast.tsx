"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { CheckCircle2, Info, Loader2, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastTone = "success" | "error" | "info" | "loading";

type Toast = {
  id: string;
  tone: ToastTone;
  message: string;
  /** loading toasts persist until dismissed/updated; others auto-dismiss. */
  duration: number | null;
  /** Optional click-through target — wraps the message in a Link when set. */
  href?: string;
  /** Clamp the message to two lines on a phone (a message preview, not an error to read in full). */
  clamp?: boolean;
  /** true once dismissed: plays the exit animation, then unmounts. */
  exiting?: boolean;
};

/** Keep in sync with the toast-out keyframe duration in globals.css. */
const EXIT_MS = 180;
/** The phone banner's drop-in. */
const ENTER_MS = 280;
/** --ease-mac, for the script-driven phone animations (WAAPI can't read a CSS var). */
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
/** Below md the toasts are a top banner; md+ keeps the docked corner. */
const BANNER_QUERY = "(max-width: 47.99rem)";

function isBanner() {
  return window.matchMedia(BANNER_QUERY).matches;
}
/** Script animations are out of reach of the global reduced-motion CSS switch. */
function isCalm() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type ToastInput = {
  tone?: ToastTone;
  message: string;
  duration?: number | null;
  href?: string;
  clamp?: boolean;
};

type ToastHandle = {
  /** Replace this toast's content (e.g. loading → success). Resets its timer. */
  update: (next: ToastInput) => void;
  dismiss: () => void;
};

type ToastApi = {
  toast: (input: ToastInput) => ToastHandle;
  success: (message: string) => ToastHandle;
  error: (message: string) => ToastHandle;
  /**
   * Wrap a promise: shows a loading toast, then success/error on settle.
   * Returns the promise so callers can await it.
   */
  promise: <T>(
    p: Promise<T>,
    msgs: { loading: string; success: string | ((v: T) => string); error: string | ((e: unknown) => string) }
  ) => Promise<T>;
};

const ToastContext = createContext<ToastApi | null>(null);

/** An error is often the only place the reason appears, so it stays longer. */
function defaultDuration(tone: ToastTone): number | null {
  if (tone === "loading") return null;
  return tone === "error" ? 10_000 : 4000;
}

const TONE_META: Record<
  ToastTone,
  {
    icon: typeof CheckCircle2;
    className: string;
    iconClass: string;
    /** The tone's rule, drawn across the top edge as the toast lands. */
    bar: string;
    live: "polite" | "assertive";
  }
> = {
  success: {
    icon: CheckCircle2,
    className: "border-primary/30",
    iconClass: "text-primary-dim",
    bar: "bg-primary",
    live: "polite",
  },
  error: {
    icon: TriangleAlert,
    className: "border-danger/40",
    iconClass: "text-danger",
    bar: "bg-danger",
    live: "assertive",
  },
  info: {
    icon: Info,
    className: "border-line-strong",
    iconClass: "text-info",
    bar: "bg-info",
    live: "polite",
  },
  loading: {
    icon: Loader2,
    className: "border-line-strong",
    iconClass: "text-muted animate-spin",
    bar: "bg-line-strong",
    live: "polite",
  },
};

export function ToastProvider({
  children,
  dismissLabel = "Dismiss",
}: {
  children: React.ReactNode;
  /**
   * Accessible name for each toast's X button — the provider's only own text.
   * Optional with the English default because (app)/layout.tsx mounts this same
   * provider for the teammate shell, which never reads a locale cookie; only
   * the client portal passes a translated one.
   */
  dismissLabel?: string;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  /** Toasts being read (hovered, focused, or in a hidden tab): no timer runs. */
  const held = useRef<Set<string>>(new Set());
  const counter = useRef(0);

  const clearTimer = useCallback((id: string) => {
    const t = timers.current.get(id);
    if (t) {
      clearTimeout(t);
      timers.current.delete(id);
    }
  }, []);

  const remove = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  /** Two-phase: flag as exiting (plays the out animation), then unmount. */
  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      held.current.delete(id);
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, exiting: true } : t))
      );
      timers.current.set(
        `${id}:exit`,
        setTimeout(() => remove(id), EXIT_MS)
      );
    },
    [clearTimer, remove]
  );

  const arm = useCallback(
    (id: string, duration: number | null) => {
      clearTimer(id);
      if (duration !== null && !held.current.has(id)) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), duration)
        );
      }
    },
    [clearTimer, dismiss]
  );

  const hold = useCallback(
    (id: string, on: boolean, duration: number | null) => {
      if (on === held.current.has(id)) return;
      if (on) {
        held.current.add(id);
        clearTimer(id);
      } else {
        held.current.delete(id);
        arm(id, duration);
      }
    },
    [arm, clearTimer]
  );

  const push = useCallback(
    (input: ToastInput): ToastHandle => {
      const tone = input.tone ?? "info";
      const duration =
        input.duration !== undefined
          ? input.duration
          : defaultDuration(tone);
      // Deterministic id (no Math.random) — a monotonic counter is enough.
      counter.current += 1;
      const id = `t${counter.current}`;
      const next: Toast = {
        id,
        tone,
        message: input.message,
        duration,
        href: input.href,
        clamp: input.clamp,
      };
      setToasts((prev) => [...prev, next]);
      arm(id, duration);

      return {
        update: (u) => {
          const uTone = u.tone ?? "info";
          const uDuration =
            u.duration !== undefined
              ? u.duration
              : defaultDuration(uTone);
          setToasts((prev) =>
            prev.map((t) =>
              t.id === id
                ? {
                    ...t,
                    tone: uTone,
                    message: u.message,
                    duration: uDuration,
                    href: u.href,
                    clamp: u.clamp ?? t.clamp,
                  }
                : t
            )
          );
          arm(id, uDuration);
        },
        dismiss: () => dismiss(id),
      };
    },
    [arm, dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      toast: push,
      success: (message) => push({ tone: "success", message }),
      error: (message) => push({ tone: "error", message }),
      promise: async (p, msgs) => {
        const handle = push({ tone: "loading", message: msgs.loading });
        try {
          const value = await p;
          handle.update({
            tone: "success",
            message:
              typeof msgs.success === "function" ? msgs.success(value) : msgs.success,
          });
          return value;
        } catch (e) {
          handle.update({
            tone: "error",
            message: typeof msgs.error === "function" ? msgs.error(e) : msgs.error,
          });
          throw e;
        }
      },
    }),
    [push]
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} onHold={hold} dismissLabel={dismissLabel} />
    </ToastContext.Provider>
  );
}

/**
 * Where the toasts live.
 *
 * md+: docked to the bottom corner, as always. Below md they drop from the top
 * like an iOS banner instead, just under the status bar and over the nav bar:
 * at the bottom they covered both composers and sat behind the keyboard. The
 * newest banner is on top (`flex-col-reverse`), as in iOS.
 *
 * z-index: 70 on a phone, above the shell's overlays (z-50) and sheets
 * (z-55), so a toast is never hidden by the sheet that caused it. md+ is 56:
 * above a desktop Sheet's backdrop (z-55), still under the daily intro (z-60).
 */
function ToastViewport({
  toasts,
  onDismiss,
  onHold,
  dismissLabel,
}: {
  toasts: Toast[];
  onDismiss: (id: string) => void;
  onHold: HoldToast;
  dismissLabel: string;
}) {
  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col-reverse items-center gap-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]",
        "md:top-auto md:bottom-0 md:z-[56] md:flex-col md:items-end md:p-4 md:pb-[max(1rem,env(safe-area-inset-bottom))] md:pl-[max(1rem,env(safe-area-inset-left))] md:pr-[max(1rem,env(safe-area-inset-right))]"
      )}
      aria-live="polite"
    >
      {toasts.map((t) => (
        <ToastItem
          key={t.id}
          toast={t}
          onDismiss={onDismiss}
          onHold={onHold}
          dismissLabel={dismissLabel}
        />
      ))}
    </div>
  );
}

/** Stop a toast's timer (`on`), or start it again from the full `duration`. */
type HoldToast = (id: string, on: boolean, duration: number | null) => void;

type Drag = {
  id: number;
  x: number;
  y: number;
  at: number;
  /** Locked after the first few px, so a swipe is either across or along. */
  axis: "x" | "y" | null;
  dx: number;
  dy: number;
};

/**
 * One toast. On a touch screen it follows the finger: sideways either way, or
 * toward the edge it came from (up for the phone banner, down for the corner),
 * and lets go past a third of its size or on a quick flick. Anything else
 * springs back. Movement the other way is damped, not refused, so it still
 * feels attached. Mouse input is untouched.
 *
 * Its timer waits while someone may be reading it: pointer over it, keyboard
 * focus inside, or the tab in the background.
 */
function ToastItem({
  toast: t,
  onDismiss,
  onHold,
  dismissLabel,
}: {
  toast: Toast;
  onDismiss: (id: string) => void;
  onHold: HoldToast;
  dismissLabel: string;
}) {
  const meta = TONE_META[t.tone];
  const Icon = meta.icon;
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  /** A drag happened: the click that ends it must not follow the link. */
  const dragged = useRef(false);
  /** Already thrown off by a swipe, so the exit below doesn't run twice. */
  const flung = useRef(false);
  const hovered = useRef(false);

  function syncHold() {
    if (t.exiting || flung.current) return;
    // :focus-visible, so a mouse click on the toast doesn't pin it for good.
    const focused = ref.current?.querySelector(":focus-visible") != null;
    onHold(t.id, hovered.current || focused || document.hidden, t.duration);
  }

  useEffect(() => {
    if (document.hidden) syncHold();
    document.addEventListener("visibilitychange", syncHold);
    return () => document.removeEventListener("visibilitychange", syncHold);
  });

  // The phone banner drops in from above the screen. A layout effect, so the
  // first frame painted is already the start of the drop, not the end of it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !isBanner() || isCalm()) return;
    el.animate(
      [
        { transform: "translateY(calc(-100% - 1rem))", opacity: 0 },
        { transform: "translateY(0)", opacity: 1 },
      ],
      { duration: ENTER_MS, easing: EASE }
    );
  }, []);

  // ...and leaves the way it came (timer or X). md+ uses the toast-out keyframe.
  useEffect(() => {
    const el = ref.current;
    if (!t.exiting || !el || flung.current || !isBanner() || isCalm()) return;
    el.animate([{ transform: "translateY(calc(-100% - 1rem))", opacity: 0 }], {
      duration: EXIT_MS,
      easing: EASE,
      fill: "forwards",
    });
  }, [t.exiting]);

  /** +1 when "toward the edge it came from" is down the screen. */
  function home() {
    return isBanner() ? -1 : 1;
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "touch" || t.exiting) return;
    dragged.current = false;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, axis: null, dx: 0, dy: 0 };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(dx, dy) < 6) return;
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      dragged.current = true;
      el.setPointerCapture(e.pointerId);
    }
    if (d.axis === "x") {
      d.dx = dx;
      d.dy = 0;
    } else {
      d.dx = 0;
      d.dy = dy * home() > 0 ? dy : dy * 0.2;
    }
    const progress =
      d.axis === "x"
        ? Math.abs(d.dx) / el.offsetWidth
        : Math.max(0, d.dy * home()) / el.offsetHeight;
    el.style.transform = `translate3d(${d.dx}px, ${d.dy}px, 0)`;
    el.style.opacity = String(1 - Math.min(progress, 1) * 0.7);
  }

  function onPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const el = ref.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!el || !d.axis) return;
    const distance = d.axis === "x" ? Math.abs(d.dx) : Math.max(0, d.dy * home());
    const size = d.axis === "x" ? el.offsetWidth : el.offsetHeight;
    const speed = distance / Math.max(1, e.timeStamp - d.at); // px per ms
    const calm = isCalm();
    if (e.type === "pointerup" && (distance > size / 3 || (speed > 0.5 && distance > 16))) {
      flung.current = true;
      const to =
        d.axis === "x"
          ? `translate3d(${Math.sign(d.dx) * (size + 32)}px, 0, 0)`
          : `translate3d(0, ${home() * (size + 32)}px, 0)`;
      if (!calm) el.animate([{ transform: to, opacity: 0 }], { duration: EXIT_MS, easing: EASE, fill: "forwards" });
      else el.style.opacity = "0";
      onDismiss(t.id);
      return;
    }
    const from = { transform: el.style.transform, opacity: el.style.opacity || "1" };
    el.style.transform = "";
    el.style.opacity = "";
    if (!calm) el.animate([from, { transform: "translate3d(0, 0, 0)", opacity: 1 }], { duration: 200, easing: EASE });
  }

  return (
    <div
      ref={ref}
      role="status"
      aria-live={meta.live}
      onPointerEnter={() => {
        hovered.current = true;
        syncHold();
      }}
      onPointerLeave={() => {
        hovered.current = false;
        syncHold();
      }}
      onFocus={syncHold}
      onBlur={syncHold}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={(e) => {
        if (!dragged.current) return;
        dragged.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      className={cn(
        "pointer-events-auto relative flex w-full max-w-sm items-start gap-2.5 overflow-hidden rounded-xl border bg-raised px-3.5 pb-3 pt-3.5 shadow-lg shadow-black/40",
        // The finger owns the toast on touch: no page pan, no text selection
        // or callout fighting the swipe.
        "touch:touch-none touch:select-none touch:[-webkit-touch-callout:none]",
        // Docked to the corner on md+ it slides in from the page's edge
        // (mirrored under RTL). The phone banner's drop is scripted above.
        t.exiting
          ? "md:motion-safe:animate-[toast-out_180ms_var(--ease-mac)_both]"
          : "md:ltr:motion-safe:animate-[toast-slide_380ms_var(--ease-mac)_both] md:rtl:motion-safe:animate-[toast-slide-rtl_380ms_var(--ease-mac)_both]",
        meta.className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-[3px] origin-left motion-safe:animate-[wipe-x_500ms_var(--ease-mac)_140ms_both] rtl:origin-right",
          meta.bar
        )}
      />
      <Icon className={cn("mt-px size-4 shrink-0", meta.iconClass)} aria-hidden />
      {t.href ? (
        <Link
          href={t.href}
          className={cn(
            "min-w-0 flex-1 text-[calc(13px*var(--text-scale,1))] leading-snug text-ink hover:underline",
            // On touch the whole banner is the link, as in iOS (the X sits above it).
            "touch:after:absolute touch:after:inset-0 touch:after:content-['']",
            t.clamp && "max-md:line-clamp-2"
          )}
        >
          {t.message}
          <LinkPending />
        </Link>
      ) : (
        <p
          className={cn(
            "min-w-0 flex-1 text-[calc(13px*var(--text-scale,1))] leading-snug text-ink",
            t.clamp && "max-md:line-clamp-2"
          )}
        >
          {t.message}
        </p>
      )}
      {/*
        -me-1, not -mr-1: the negative margin bleeds the X outward into the
        toast's own padding. Under RTL the button sits at the row's visual
        left, so a physical right margin would pull it inward over the
        message instead.
        On touch the button is a 44px box whose negative margins sit inside the
        toast's padding, so the icon stays where it was and the row barely grows.
        relative z-10 keeps it above the stretched link.
      */}
      <button
        type="button"
        onClick={() => onDismiss(t.id)}
        className="pressable relative z-10 -me-1 -mt-0.5 shrink-0 rounded p-0.5 text-faint transition-colors hover:text-ink touch:-my-2.5 touch:-me-3 touch:grid touch:size-11 touch:place-items-center touch:p-0"
        aria-label={dismissLabel}
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}
