"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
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
  /** true once dismissed: plays the exit animation, then unmounts. */
  exiting?: boolean;
};

/** Keep in sync with the toast-out keyframe duration in globals.css. */
const EXIT_MS = 180;

type ToastInput = {
  tone?: ToastTone;
  message: string;
  duration?: number | null;
  href?: string;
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

const DEFAULT_DURATION = 4000;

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
      if (duration !== null) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), duration)
        );
      }
    },
    [clearTimer, dismiss]
  );

  const push = useCallback(
    (input: ToastInput): ToastHandle => {
      const tone = input.tone ?? "info";
      const duration =
        input.duration !== undefined
          ? input.duration
          : tone === "loading"
            ? null
            : DEFAULT_DURATION;
      // Deterministic id (no Math.random) — a monotonic counter is enough.
      counter.current += 1;
      const id = `t${counter.current}`;
      const next: Toast = {
        id,
        tone,
        message: input.message,
        duration,
        href: input.href,
      };
      setToasts((prev) => [...prev, next]);
      arm(id, duration);

      return {
        update: (u) => {
          const uTone = u.tone ?? "info";
          const uDuration =
            u.duration !== undefined
              ? u.duration
              : uTone === "loading"
                ? null
                : DEFAULT_DURATION;
          setToasts((prev) =>
            prev.map((t) =>
              t.id === id
                ? {
                    ...t,
                    tone: uTone,
                    message: u.message,
                    duration: uDuration,
                    href: u.href,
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
      <ToastViewport toasts={toasts} onDismiss={dismiss} dismissLabel={dismissLabel} />
    </ToastContext.Provider>
  );
}

function ToastViewport({
  toasts,
  onDismiss,
  dismissLabel,
}: {
  toasts: Toast[];
  onDismiss: (id: string) => void;
  dismissLabel: string;
}) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:items-end"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const meta = TONE_META[t.tone];
        const Icon = meta.icon;
        return (
          <div
            key={t.id}
            role="status"
            aria-live={meta.live}
            className={cn(
              "pointer-events-auto relative flex w-full max-w-sm items-start gap-2.5 overflow-hidden rounded-xl border bg-raised px-3.5 pb-3 pt-3.5 shadow-lg shadow-black/40",
              // Centred on a phone it rises; docked to the corner on sm+ it
              // slides in from the page's edge (mirrored under RTL).
              t.exiting
                ? "motion-safe:animate-[toast-out_180ms_var(--ease-mac)_both]"
                : "motion-safe:animate-[toast-in_220ms_var(--ease-mac)_both] sm:ltr:motion-safe:animate-[toast-slide_380ms_var(--ease-mac)_both] sm:rtl:motion-safe:animate-[toast-slide-rtl_380ms_var(--ease-mac)_both]",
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
                className="min-w-0 flex-1 text-[calc(13px*var(--text-scale,1))] leading-snug text-ink hover:underline"
              >
                {t.message}
              </Link>
            ) : (
              <p className="min-w-0 flex-1 text-[calc(13px*var(--text-scale,1))] leading-snug text-ink">{t.message}</p>
            )}
            {/*
              -me-1, not -mr-1: the negative margin bleeds the X outward into the
              toast's own padding. Under RTL the button sits at the row's visual
              left, so a physical right margin would pull it inward over the
              message instead.
            */}
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="-me-1 -mt-0.5 shrink-0 rounded p-0.5 text-faint transition-colors hover:text-ink"
              aria-label={dismissLabel}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}
