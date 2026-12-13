"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Loader2, MoreHorizontal } from "lucide-react";
import { haptic } from "@/lib/native-bridge";
import { useScrollLock } from "@/lib/use-scroll-lock";
import { buttonClasses, cn, iconButtonSize } from "@/lib/utils";

/*
 * KaguOs bottom sheets: Sheet, ActionSheet, ConfirmSheet and MoreButton.
 *
 * WHERE TO USE WHAT
 * - Sheet: any phone overlay with content (a picker, a filter form, a list).
 * - ActionSheet: "pick one of these actions" (a row's ⋯ menu, a "+" with
 *   several things to create). Rows plus an automatic Cancel.
 * - ConfirmSheet: "are you sure?" before a destructive or expensive action.
 * - MoreButton: a ready-made ⋯ icon button that opens an ActionSheet. This is
 *   what replaces a row of 3–5 tiny icon buttons on phone.
 *
 * PHONE VS DESKTOP
 * The caller decides whether to use a sheet at all. The usual pattern is
 * `const touch = useIsTouch()` (lib/use-touch.ts), then a Sheet on touch and
 * the existing popover otherwise; the pickers in this folder do exactly that.
 * Sheet still renders properly everywhere: below md it is a bottom sheet with
 * a grabber and swipe-to-dismiss; from md up it is a centred dialog (no
 * grabber, no swipe; backdrop click and Escape still close it), so a caller
 * that wants the same overlay on both may simply always render a Sheet.
 *
 * STACKING
 * z-[55]. Above the phone tab bar / nav bar and every legacy overlay
 * (CreateOverlay z-40, the old z-50 dialogs, command palette, lightbox), below
 * the route progress bar and the daily intro (z-[60]). Sheets portal to
 * <body> in mount order, so a sheet opened from inside a sheet lands on top.
 */

/** Sits above shell chrome and the z-40/z-50 overlays. See STACKING above. */
const Z = "z-[55]";

/* ─────────────────────────────── Sheet ─────────────────────────────── */

export type SheetProps = {
  /** Controlled. The sheet animates out after this turns false. */
  open: boolean;
  /**
   * Called for every dismissal: swipe down, backdrop tap, Escape, the hidden
   * screen-reader Close button. Set `open` to false in it.
   */
  onClose: () => void;
  /** Visible heading; also names the dialog for screen readers. */
  title?: ReactNode;
  /** Accessible name when there is no visible `title`. */
  label?: string;
  children: ReactNode;
  /**
   * "auto" (default): as tall as its content, up to ~88% of the visible area.
   * "full": the whole height under the status bar (long lists, notifications).
   */
  size?: "auto" | "full";
  /**
   * Pinned under the scrolling body and padded for the home indicator. Put
   * the sheet's buttons here (Cancel / Done / Save), full width.
   */
  footer?: ReactNode;
  /**
   * Element to focus on open. Leave it off on touch for anything with a text
   * field: by default the sheet focuses its own container, so the keyboard
   * never pops up uninvited.
   */
  initialFocus?: RefObject<HTMLElement | null>;
  /**
   * Where focus goes back to on close, when it isn't simply whatever was
   * focused at open (an iPhone doesn't focus a tapped button). MoreButton
   * passes its ⋯ button, ConfirmButton itself.
   */
  returnFocus?: RefObject<HTMLElement | null>;
  /**
   * false = no swipe, no backdrop/Escape dismissal, no grabber (e.g. while a
   * save is pending). Default true.
   */
  dismissible?: boolean;
  /** Drop the body's default padding (px-4 / bottom) for full-bleed rows. */
  flush?: boolean;
  /** Extra classes for the panel (e.g. a max-width on desktop). */
  className?: string;
  /** Text of the screen-reader-only close control. Default "Close". */
  closeLabel?: string;
};

/**
 * Bottom sheet, portalled to <body>.
 *
 * - Grabber + swipe down to dismiss with real finger-follow and a velocity
 *   threshold. Dragging works from the header always, and from the body when
 *   the content (and whatever scroller the finger is on) is scrolled to top.
 *   Add `data-sheet-no-drag` to an element that must own vertical drags.
 * - Backdrop tap and Escape dismiss (only the topmost sheet reacts).
 * - Locks background scroll (useScrollLock), traps Tab focus inside, and
 *   gives focus back to the trigger on close.
 * - Lifts above the on-screen keyboard: it stands on `var(--kb)` and its max
 *   height is measured from the visible area above the keyboard.
 * - Events from inside the sheet do NOT bubble to the React parents of the
 *   component that rendered it (click, keydown, pointer, submit). A sheet
 *   rendered inside a clickable row or a <form> stays a separate surface.
 *
 * ```tsx
 * const [open, setOpen] = useState(false);
 * <Sheet
 *   open={open}
 *   onClose={() => setOpen(false)}
 *   title="Filters"
 *   footer={<Button className="w-full" onClick={() => setOpen(false)}>Done</Button>}
 * >
 *   <FilterFields />
 * </Sheet>
 * ```
 */
export function Sheet({
  open,
  onClose,
  title,
  label,
  children,
  size = "auto",
  footer,
  initialFocus,
  returnFocus,
  dismissible = true,
  flush = false,
  className,
  closeLabel = "Close",
}: SheetProps) {
  const client = useIsClient();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  // Set when a swipe flung the panel out, until it's gone or re-opened.
  const dragDismissed = useRef(false);

  // Mounted while open AND while the exit plays. "Adjust state during render"
  // rather than an effect (react-hooks/set-state-in-effect): opening mounts in
  // the same commit, so the content exists the first frame the sheet does.
  const [rendered, setRendered] = useState(open);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setRendered(true);
  }
  const closing = rendered && !open;

  // Latest props for the native listeners below, which are bound once per
  // mount. Synced in a layout effect, not during render (react-hooks/refs).
  const latest = useRef({ onClose, dismissible });
  useLayoutEffect(() => {
    latest.current = { onClose, dismissible };
  });

  // The lock follows `open`, not `rendered`: the page is scrollable again the
  // moment a dismissal starts, so an action that scrolls the page from
  // onClose/onSelect isn't undone by the restore 240ms later.
  useScrollLock(open);

  // Re-opening a sheet that was flung away by a drag: wipe the inline styles
  // the drag left behind, or the panel would open off-screen.
  useLayoutEffect(() => {
    if (!open) return;
    resetInline(panelRef.current, backdropRef.current);
    dragDismissed.current = false;
  }, [open]);

  // Unmount once the exit is over. transitionend is the normal path (see
  // onTransitionEnd); this timer covers the cases where no transition runs.
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => setRendered(false), 450);
    return () => clearTimeout(t);
  }, [closing]);

  // Focus in on open, back out on unmount.
  //
  // The way back is resolved at close, not at open, because a sheet opened
  // from another sheet often outlives it: ⋯ → ActionSheet → Delete →
  // ConfirmSheet. The ConfirmSheet opens on a row of the ActionSheet, which
  // then closes (and skips its own restore, focus being in the ConfirmSheet).
  // So every open sheet registers how to find ITS way back (restoreTargets),
  // and a sheet whose own opener is gone, or inside a closing sheet, falls
  // back to its parent sheet's: focus lands on the ⋯ button again.
  useEffect(() => {
    if (!rendered || !client) return;
    const panel = panelRef.current;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const host = active?.closest<HTMLElement>("[data-sheet-panel]") ?? null;
    const inherited = host ? restoreTargets.get(host) : undefined;
    const opener = returnFocus?.current ?? active;
    const resolve = () => (usableTarget(opener) ? opener : (inherited?.() ?? null));
    if (panel) restoreTargets.set(panel, resolve);
    const target = initialFocus?.current ?? panel;
    target?.focus({ preventScroll: true });
    return () => {
      // Only take focus back if it's still ours (or lost to <body>, which is
      // where it goes when the panel leaves the DOM): an onSelect that moved
      // focus somewhere on purpose keeps it. On touch, never refocus a text
      // field, which would raise the keyboard.
      const now = document.activeElement;
      const ours = !now || now === document.body || panel?.contains(now);
      if (!ours) return;
      const back = resolve();
      if (!back || (isTouch() && isTextField(back))) return;
      back.focus({ preventScroll: true });
    };
    // initialFocus / returnFocus are read once per open on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rendered, client]);

  // Escape closes the topmost open sheet only. Capture phase on purpose: the
  // portal root below stops React keydown propagation, and React does that
  // with a native stopPropagation at <body> (the portal container), so a
  // bubbling document listener would never hear an Escape pressed inside.
  useEffect(() => {
    if (!open) return;
    const token = {};
    openSheets.push(token);
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || openSheets.at(-1) !== token) return;
      if (!latest.current.dismissible) return;
      event.preventDefault();
      latest.current.onClose();
    }
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      openSheets.splice(openSheets.indexOf(token), 1);
    };
  }, [open]);

  // ── Swipe to dismiss ──
  // Native, non-passive touch listeners: React's touchmove is passive, and
  // the drag has to preventDefault the first move or iOS starts scrolling and
  // ignores every later preventDefault. Transforms are written straight to
  // the DOM, so a drag never re-renders.
  useEffect(() => {
    const panel = panelRef.current;
    if (!rendered || !panel) return;

    type Drag = {
      mode: "header" | "body" | "drag" | "none";
      startX: number;
      startY: number;
      lastY: number;
      lastT: number;
      velocity: number; // px per ms, positive = downward
      offset: number;
    };
    let drag: Drag | null = null;

    function onStart(event: TouchEvent) {
      drag = null;
      if (!latest.current.dismissible || isWide() || event.touches.length > 1) return;
      const target = event.target as Element;
      const fromHeader = headerRef.current?.contains(target) ?? false;
      if (!fromHeader) {
        if (target.closest("[data-sheet-no-drag]")) return;
        if (scrolledAncestor(target, panel!)) return;
      }
      const t = event.touches[0];
      drag = {
        mode: fromHeader ? "header" : "body",
        startX: t.clientX,
        startY: t.clientY,
        lastY: t.clientY,
        lastT: event.timeStamp,
        velocity: 0,
        offset: 0,
      };
    }

    function onMove(event: TouchEvent) {
      if (!drag || drag.mode === "none") return;
      const t = event.touches[0];
      const dy = t.clientY - drag.startY;
      const dx = t.clientX - drag.startX;

      if (drag.mode !== "drag") {
        // The first move decides. From the body only a downward, mostly
        // vertical move becomes a drag; anything else is the content's own
        // scroll (or a horizontal strip) and is left alone.
        if (drag.mode === "body" && (dy <= 0 || Math.abs(dx) > Math.abs(dy))) {
          drag.mode = "none";
          return;
        }
        drag.mode = "drag";
        panel!.style.transition = "none";
        if (backdropRef.current) backdropRef.current.style.transition = "none";
      }

      event.preventDefault();
      const dt = event.timeStamp - drag.lastT;
      if (dt > 0) {
        const v = (t.clientY - drag.lastY) / dt;
        drag.velocity = drag.velocity * 0.2 + v * 0.8;
      }
      drag.lastY = t.clientY;
      drag.lastT = event.timeStamp;
      // No upward travel: the panel is anchored to the bottom edge, and
      // lifting it would open a gap underneath.
      drag.offset = Math.max(0, dy);
      panel!.style.transform = `translateY(${drag.offset}px)`;
      if (backdropRef.current) {
        const progress = Math.min(1, drag.offset / panel!.offsetHeight);
        backdropRef.current.style.opacity = String(1 - progress);
      }
    }

    function onEnd(event: TouchEvent) {
      if (!drag || drag.mode !== "drag") {
        drag = null;
        return;
      }
      const { offset } = drag;
      // A finger that stopped before lifting carries no fling.
      const velocity = event.timeStamp - drag.lastT > 80 ? 0 : drag.velocity;
      drag = null;
      const height = panel!.offsetHeight;
      const backdrop = backdropRef.current;
      const fling = velocity > 0.5 && offset > 8;
      if (fling || offset > height * 0.35) {
        // Carry on from the finger to fully out, on the decelerating curve
        // (the gesture already supplied the acceleration), then close.
        dragDismissed.current = true;
        panel!.style.transition = "transform 220ms var(--ease-mac)";
        panel!.style.transform = "translateY(calc(100% + var(--kb, 0px)))";
        if (backdrop) {
          backdrop.style.transition = "opacity 220ms var(--ease-mac)";
          backdrop.style.opacity = "0";
        }
        haptic("light");
        latest.current.onClose();
      } else {
        // Not far or fast enough: settle back.
        panel!.style.transition = "transform 300ms var(--ease-mac)";
        panel!.style.transform = "";
        if (backdrop) {
          backdrop.style.transition = "opacity 300ms var(--ease-mac)";
          backdrop.style.opacity = "";
        }
      }
    }

    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd);
    panel.addEventListener("touchcancel", onEnd);
    return () => {
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", onEnd);
    };
    // `client` too: a sheet that is open during hydration only gets its panel
    // on the render after.
  }, [rendered, client]);

  function onTransitionEnd(event: React.TransitionEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (closing) {
      setRendered(false);
      return;
    }
    if (dragDismissed.current && open) {
      // Flung away but the parent kept it open (e.g. it refused to close
      // while saving): bring it back.
      dragDismissed.current = false;
      resetInline(panelRef.current, backdropRef.current, true);
    } else if (!dragDismissed.current) {
      // A settle-back finished; hand the transition back to the stylesheet.
      event.currentTarget.style.transition = "";
      if (backdropRef.current) backdropRef.current.style.transition = "";
    }
  }

  // Focus trap: Tab and Shift+Tab cycle inside the panel.
  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = focusables(panel);
    if (items.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!client || !rendered) return null;

  const state = closing ? "closing" : "open";
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 flex items-end justify-center pb-[var(--kb,0px)] md:items-center md:p-6",
        Z,
        closing && "pointer-events-none"
      )}
      // Keep the sheet's events away from the React parents of whoever
      // rendered it (rows with onClick, the Dropdown's key handler, forms).
      onClick={stop}
      onKeyDown={stop}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onSubmit={stop}
    >
      <div
        ref={backdropRef}
        data-state={state}
        aria-hidden
        onClick={() => {
          if (dismissible) onClose();
        }}
        className="sheet-backdrop absolute inset-0 touch-none bg-bg/70"
      />
      <div
        ref={panelRef}
        data-sheet-panel
        // The panel is a programmatic focus target (focused on open so the
        // keyboard never pops uninvited), not a control: no 2px ring around
        // the whole sheet. Its buttons and fields keep theirs.
        data-no-ring
        role="dialog"
        aria-modal="true"
        aria-labelledby={title != null ? titleId : undefined}
        aria-label={title != null ? undefined : label}
        tabIndex={-1}
        data-state={state}
        onKeyDown={onKeyDown}
        onTransitionEnd={onTransitionEnd}
        className={cn(
          "sheet-panel relative flex w-full flex-col overflow-hidden outline-none",
          "rounded-t-2xl border-t border-line-strong bg-raised/95 shadow-2xl shadow-black/40 backdrop-blur-md",
          "pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]",
          // Heights are % of the overlay's content box, which already stops
          // at the keyboard (pb-[--kb] above), so they track the visible area.
          size === "full"
            ? "h-[calc(100%-max(env(safe-area-inset-top),0.75rem)-0.5rem)]"
            : "max-h-[min(88%,calc(100%-env(safe-area-inset-top)-0.5rem))]",
          "md:max-w-lg md:rounded-2xl md:border md:pl-0 md:pr-0",
          size === "full" ? "md:h-[min(85%,48rem)]" : "md:max-h-[85%]",
          className
        )}
      >
        <div
          ref={headerRef}
          className={cn("chrome shrink-0", dismissible && "touch-none md:touch-auto")}
        >
          {dismissible && (
            // The grabber: says "this can be swiped away". Phone only.
            <span
              aria-hidden
              className="mx-auto mt-2 block h-[5px] w-9 rounded-full bg-line-strong md:hidden"
            />
          )}
          {title != null ? (
            <h2
              id={titleId}
              className="px-4 pb-3 pt-3 text-[calc(17px*var(--text-scale,1))] font-semibold tracking-tight text-ink md:pt-5"
            >
              {title}
            </h2>
          ) : (
            <div className="h-3 md:h-2" />
          )}
        </div>

        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain",
            !flush && "px-4",
            // Without a footer the body is the last thing above the home
            // indicator, so it carries the safe-area padding itself. With the
            // keyboard up (data-kb-open on <html>, use-keyboard-inset.ts) the
            // sheet stands on the keyboard and that padding would be dead air.
            !footer &&
              (flush
                ? "pb-[env(safe-area-inset-bottom)] [[data-kb-open]_&]:pb-0"
                : "pb-[max(1rem,env(safe-area-inset-bottom))] [[data-kb-open]_&]:pb-4"),
            // With a footer, room between the last control and its hairline
            // (none when there's no body content, e.g. a title-only confirm).
            footer != null && !flush && "pb-4 empty:pb-0"
          )}
        >
          {children}
        </div>

        {footer != null && (
          <div className="chrome shrink-0 border-t border-line px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [[data-kb-open]_&]:pb-3">
            {footer}
          </div>
        )}

        {/* VoiceOver can't swipe the sheet or press Escape, and the backdrop
            sits outside the modal: this is its way out. */}
        {dismissible && (
          <button type="button" onClick={onClose} className="sr-only">
            {closeLabel}
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}

/* ──────────────────────────── ActionSheet ──────────────────────────── */

export type SheetAction = {
  label: string;
  icon?: ReactNode;
  /** Red label and icon. */
  destructive?: boolean;
  disabled?: boolean;
  /** The current choice in a pick-one sheet (a status, a sort). Announced as
      current (aria-current plus a screen-reader "(current)"), since the
      visible mark is an icon. */
  current?: boolean;
  /** Runs right after the sheet starts closing. */
  onSelect: () => void;
};

export type ActionSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Optional heading, e.g. the name of the row the actions apply to. */
  title?: ReactNode;
  actions: SheetAction[];
  /** Default "Cancel". */
  cancelLabel?: string;
  /** See Sheet `returnFocus`. */
  returnFocus?: RefObject<HTMLElement | null>;
  /** Text of the screen-reader-only close control. Default "Close". */
  closeLabel?: string;
};

/**
 * A list of actions plus Cancel, the iOS action sheet. Rows are 50px, so
 * every one is a comfortable target; destructive rows are red. Picking a row
 * closes the sheet, gives a light haptic, then runs its `onSelect`.
 *
 * ```tsx
 * const [open, setOpen] = useState(false);
 * <ActionSheet
 *   open={open}
 *   onClose={() => setOpen(false)}
 *   title={transaction.description}
 *   actions={[
 *     { label: "Edit", icon: <Pencil />, onSelect: startEdit },
 *     { label: "Duplicate", icon: <Copy />, onSelect: duplicate },
 *     { label: "Delete", icon: <Trash2 />, destructive: true, onSelect: () => setConfirming(true) },
 *   ]}
 * />
 * ```
 * For a row's ⋯ menu, MoreButton below wires this up for you.
 */
export function ActionSheet({
  open,
  onClose,
  title,
  actions,
  cancelLabel = "Cancel",
  returnFocus,
  closeLabel,
}: ActionSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      returnFocus={returnFocus}
      closeLabel={closeLabel}
      label="Actions"
      flush
      className="md:max-w-sm"
      footer={
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("outline", "md", "w-full text-base font-medium")}
        >
          {cancelLabel}
        </button>
      }
    >
      <ul className="divide-y divide-line">
        {actions.map((action, i) => (
          // Index first: two rows may share a label (two projects with the
          // same name in "Move to…").
          <li key={`${i}-${action.label}`}>
            <button
              type="button"
              disabled={action.disabled}
              aria-current={action.current || undefined}
              onClick={() => {
                haptic("light");
                onClose();
                action.onSelect();
              }}
              className={cn(sheetRowClass, action.destructive ? "text-danger" : "text-ink")}
            >
              {action.icon != null && (
                <span
                  aria-hidden
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center [&_svg]:size-[18px]",
                    action.destructive ? "text-danger" : "text-muted"
                  )}
                >
                  {action.icon}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate">
                {action.label}
                {action.current && <span className="sr-only"> (current)</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/* ──────────────────────────── ConfirmSheet ─────────────────────────── */

export type ConfirmSheetProps = {
  open: boolean;
  onClose: () => void;
  /** The question, e.g. "Delete this transaction?". */
  title: ReactNode;
  /** One line of consequence, e.g. "This can't be undone." */
  message?: ReactNode;
  /** The confirm button's words, e.g. "Delete". */
  confirmLabel: string;
  /** Red confirm button and a warning haptic. */
  destructive?: boolean;
  onConfirm: () => void;
  /**
   * Leave undefined for the simple case: confirming runs `onConfirm` and the
   * sheet closes straight away. Pass a boolean to keep the sheet up while an
   * async action runs: confirming only calls `onConfirm`, `pending` shows a
   * spinner and blocks dismissal, and you close the sheet yourself when done.
   */
  pending?: boolean;
  /** Default "Cancel". */
  cancelLabel?: string;
  /** See Sheet `returnFocus`. */
  returnFocus?: RefObject<HTMLElement | null>;
  /** Text of the screen-reader-only close control. Default "Close". */
  closeLabel?: string;
};

/**
 * Native-style "are you sure?": the question, an optional line of
 * consequence, the confirm button and Cancel.
 *
 * ```tsx
 * const [confirming, setConfirming] = useState(false);
 * <ConfirmSheet
 *   open={confirming}
 *   onClose={() => setConfirming(false)}
 *   title="Delete this task?"
 *   message="Its notes and screenshots go with it."
 *   confirmLabel="Delete"
 *   destructive
 *   onConfirm={() => run(() => deleteTask(task.id))}
 * />
 * ```
 */
export function ConfirmSheet({
  open,
  onClose,
  title,
  message,
  confirmLabel,
  destructive,
  onConfirm,
  pending,
  cancelLabel = "Cancel",
  returnFocus,
  closeLabel,
}: ConfirmSheetProps) {
  const managed = pending !== undefined;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      returnFocus={returnFocus}
      closeLabel={closeLabel}
      dismissible={!pending}
      className="md:max-w-sm"
      footer={
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={() => {
              haptic(destructive ? "warning" : "light");
              onConfirm();
              if (!managed) onClose();
            }}
            className={buttonClasses(
              destructive ? "danger" : "primary",
              "md",
              cn("w-full text-base", destructive && "bg-danger/10 font-medium")
            )}
          >
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {confirmLabel}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onClose}
            className={buttonClasses("outline", "md", "w-full text-base")}
          >
            {cancelLabel}
          </button>
        </div>
      }
    >
      {message != null && (
        <p className="pb-1 text-[calc(15px*var(--text-scale,1))] text-muted">{message}</p>
      )}
    </Sheet>
  );
}

/* ──────────────────────────── MoreButton ───────────────────────────── */

/**
 * The ⋯ button that opens an ActionSheet. 44px on touch, 32px on desktop
 * (`iconButtonSize`). Its click doesn't bubble or follow a surrounding link,
 * so it can sit inside a clickable row or a <Link> cell.
 *
 * Typical phone-only use, keeping the desktop icon buttons as they are:
 * ```tsx
 * <div className="flex items-center gap-1 touch:hidden">{desktopIconButtons}</div>
 * <MoreButton
 *   className="hidden touch:inline-flex"
 *   label="Transaction actions"
 *   title={t.description}
 *   actions={[
 *     { label: "Edit", icon: <Pencil />, onSelect: startEdit },
 *     { label: "Delete", icon: <Trash2 />, destructive: true, onSelect: askDelete },
 *   ]}
 * />
 * ```
 */
export function MoreButton({
  actions,
  title,
  label = "More actions",
  className,
  disabled,
}: {
  actions: SheetAction[];
  /** Heading inside the sheet. */
  title?: ReactNode;
  /** Accessible name of the button. Default "More actions". */
  label?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled || actions.length === 0}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
        className={cn(
          "chrome pressable inline-flex shrink-0 items-center justify-center rounded-md text-muted",
          "transition-colors duration-150 hover:bg-raised hover:text-ink active:bg-raised",
          "disabled:pointer-events-none disabled:opacity-50",
          iconButtonSize,
          className
        )}
      >
        <MoreHorizontal className="size-4 touch:size-5" aria-hidden />
      </button>
      <ActionSheet
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        actions={actions}
        returnFocus={buttonRef}
      />
    </>
  );
}

/* ───────────────────────────── Helpers ─────────────────────────────── */

/**
 * The shared look of a tappable row inside a sheet: 50px, full width, a
 * background-only pressed state on touch (`pressable-row`: no scale, no dim),
 * hover fill on desktop, not selectable. Pickers in this
 * folder and ActionSheet use it; use it for custom sheet lists too.
 */
export const sheetRowClass = cn(
  "chrome pressable-row flex min-h-[50px] w-full items-center gap-3 px-4 text-start text-base",
  "transition-colors duration-150 hover:bg-surface [--row-pressed:var(--surface)]",
  "disabled:pointer-events-none disabled:opacity-40"
);

/**
 * The text of the <label for={id}>, if the page has one. Lets a picker title
 * its sheet with the field's own label ("Due date") without a new prop.
 * Call it from an event handler, not during render.
 */
export function labelTextFor(id: string | undefined): string | undefined {
  if (!id || typeof document === "undefined") return undefined;
  const el = document.querySelector(`label[for="${CSS.escape(id)}"]`);
  const text = el?.textContent?.trim();
  return text || undefined;
}

/** Open sheets in opening order; only the last one answers Escape. */
const openSheets: object[] = [];

/** Each mounted sheet panel → how to find the element focus returns to when
    it closes. A sheet opened from inside another one inherits this as its
    fallback (see the focus effect in Sheet). */
const restoreTargets = new WeakMap<HTMLElement, () => HTMLElement | null>();

/** Still on the page, focusable in principle, and not inside a sheet that is
    on its way out (focus there would be lost again a moment later). */
function usableTarget(el: HTMLElement | null): el is HTMLElement {
  return (
    !!el &&
    el.isConnected &&
    el !== document.body &&
    !el.closest('[data-sheet-panel][data-state="closing"]')
  );
}

const noopSubscribe = () => () => {};
/** False on the server and during hydration, true after: portals need <body>. */
function useIsClient() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}

function isWide() {
  return window.matchMedia("(min-width: 48rem)").matches;
}

function isTouch() {
  return window.matchMedia("(hover: none)").matches;
}

function isTextField(el: Element) {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !["button", "checkbox", "radio", "range", "color", "file", "submit", "reset", "image", "hidden"].includes(el.type);
}

/** True when the touch started inside a scroller that isn't at its top. */
function scrolledAncestor(from: Element, stop: Element) {
  for (let el: Element | null = from; el && el !== stop.parentElement; el = el.parentElement) {
    if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) return true;
  }
  return false;
}

function focusables(root: HTMLElement) {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
    )
  ).filter((el) => !el.closest("[inert]") && el.getClientRects().length > 0);
}

/**
 * Clear what a drag wrote. `animate` lets a flung-away panel glide back
 * instead of snapping.
 */
function resetInline(
  panel: HTMLElement | null,
  backdrop: HTMLElement | null,
  animate = false
) {
  if (panel) {
    panel.style.transition = animate ? "transform 300ms var(--ease-mac)" : "";
    panel.style.transform = "";
  }
  if (backdrop) {
    backdrop.style.transition = animate ? "opacity 300ms var(--ease-mac)" : "";
    backdrop.style.opacity = "";
  }
}
