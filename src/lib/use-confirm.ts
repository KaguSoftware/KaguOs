"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isTouchDevice } from "@/lib/use-touch";

/** Words for the phone confirm sheet. See `useConfirm`'s third argument. */
export type ConfirmSheetCopy = {
  /** The question, e.g. "Delete this transaction?". */
  title: string;
  /** The confirm button's words, e.g. "Delete". */
  confirmLabel: string;
  message?: string;
  /** Red confirm button. Default true: this hook guards destructive actions. */
  destructive?: boolean;
  /** The sheet's second button. Default "Cancel": pass it on localized screens. */
  cancelLabel?: string;
  /** The sheet's screen-reader close control. Default "Close". */
  closeLabel?: string;
};

/**
 * Two-step confirm without a modal: the first press arms the control, the
 * second fires it. The arming disappears on its own after `timeoutMs` so a
 * misclick never leaves a live destructive trigger sitting under the cursor.
 *
 * The control decides how "armed" looks (a changed label, a changed tone) —
 * this hook only owns the state and the timer.
 *
 * On touch, "tap again" is a website habit, so a caller can opt into the
 * native pattern instead by passing `sheet` copy: then on a touch device the
 * first press opens a ConfirmSheet (components/ui/sheet.tsx) and confirming
 * there fires the action. Render the sheet with the returned props:
 *
 * ```tsx
 * const { armed, trigger, sheetProps } = useConfirm(cancelIt, 3000, {
 *   title: "Mark this canceled?",
 *   confirmLabel: "Mark canceled",
 * });
 * <Button onClick={trigger}>{armed ? "Click again" : "Cancel"}</Button>
 * <ConfirmSheet {...sheetProps} />
 * ```
 *
 * Without `sheet` the hook behaves exactly as before on every device, and
 * `sheetProps.open` simply stays false. Desktop always uses the two-step.
 */
export function useConfirm(
  onConfirm: () => void,
  timeoutMs = 3000,
  sheet?: ConfirmSheetCopy
) {
  const [armed, setArmed] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const trigger = useCallback(() => {
    // Read at press time (not render time), so it is never stale or
    // hydration-sensitive.
    if (sheet && isTouchDevice()) {
      setSheetOpen(true);
      return;
    }
    if (!armed) {
      setArmed(true);
      timer.current = setTimeout(() => setArmed(false), timeoutMs);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    setArmed(false);
    onConfirm();
  }, [armed, onConfirm, timeoutMs, sheet]);

  const sheetProps = {
    open: sheetOpen,
    onClose: () => setSheetOpen(false),
    onConfirm,
    title: sheet?.title ?? "",
    confirmLabel: sheet?.confirmLabel ?? "",
    message: sheet?.message,
    destructive: sheet?.destructive ?? true,
    cancelLabel: sheet?.cancelLabel,
    closeLabel: sheet?.closeLabel,
  };

  return { armed, trigger, sheetProps };
}
