"use client";

import { forwardRef, isValidElement, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { haptic } from "@/lib/native-bridge";
import { useIsTouch } from "@/lib/use-touch";
import { useConfirm } from "@/lib/use-confirm";
import { ConfirmSheet } from "@/components/ui/sheet";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "@/lib/utils";

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button({ className, variant = "outline", size = "md", ...props }, ref) {
    return (
      <button
        ref={ref}
        className={buttonClasses(variant, size, className)}
        {...props}
      />
    );
  }
);

/** Submit button for server-action forms — shows pending state automatically. */
export function SubmitButton({
  children,
  disabled,
  ...props
}: ButtonProps & { ref?: React.Ref<HTMLButtonElement> }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      disabled={pending || disabled}
      aria-busy={pending}
      {...props}
    >
      {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}

/**
 * Destructive action with an inline two-step confirm (no modal) on desktop.
 *
 * On touch the second tap becomes a native-style ConfirmSheet instead: the
 * first tap opens it, its confirm button fires `onConfirm`. Pass `sheetTitle`
 * (the question naming the object, e.g. `Delete “Spring sprint”?`) and
 * `sheetMessage` (one line of consequence) for that sheet; without them its
 * question falls back to `confirmLabel` ("Really delete?"). Its confirm button
 * reads `sheetConfirmLabel` if given, else the button's own visible text
 * ("Delete sprint"), else "Delete" for an icon-only button that is red or has
 * a `sheetTitle` (an icon-only ghost trash button), else its screen-reader
 * label or "Confirm" as before. On a localized screen also pass
 * `sheetCancelLabel` and `sheetCloseLabel` (the sheet's second button and its
 * screen-reader close control, "Cancel" and "Close" by default). Desktop is
 * unchanged: `confirmLabel` is the armed label.
 */
export function ConfirmButton({
  children,
  confirmLabel,
  sheetTitle,
  sheetMessage,
  sheetConfirmLabel,
  sheetCancelLabel,
  sheetCloseLabel,
  onConfirm,
  ...props
}: ButtonProps & {
  confirmLabel?: string;
  /** Touch only: the confirm sheet's question. */
  sheetTitle?: string;
  /** Touch only: the confirm sheet's line of consequence. */
  sheetMessage?: string;
  /** Touch only: the confirm sheet's button. See the fallbacks above. */
  sheetConfirmLabel?: string;
  /** Touch only: the confirm sheet's second button. Default "Cancel". */
  sheetCancelLabel?: string;
  /** Touch only: the confirm sheet's screen-reader close control. Default "Close". */
  sheetCloseLabel?: string;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  // Icon-only: "Delete" when it's red or names its object in a sheetTitle;
  // otherwise what it always said (its screen-reader label, or "Confirm").
  const iconOnlyLabel =
    !props.variant || props.variant === "danger" || sheetTitle
      ? "Delete"
      : textOf(children, true) || "Confirm";
  const { armed, trigger, sheetProps } = useConfirm(onConfirm, 3000, {
    title: sheetTitle ?? confirmLabel ?? "Are you sure?",
    message: sheetMessage,
    confirmLabel: sheetConfirmLabel ?? (textOf(children) || iconOnlyLabel),
    cancelLabel: sheetCancelLabel,
    closeLabel: sheetCloseLabel,
  });
  const touch = useIsTouch();
  // "Click" is a website word: on a phone the copy says "Tap".
  const label =
    confirmLabel ?? (touch ? "Tap again to confirm" : "Click again to confirm");

  return (
    <>
      <Button
        ref={ref}
        variant="danger"
        onClick={() => {
          if (armed) haptic("warning");
          trigger();
        }}
        {...props}
      >
        {armed ? label : children}
      </Button>
      {/* Focus comes back to this button when the sheet closes, even on an
          iPhone, where tapping a button doesn't focus it. */}
      <ConfirmSheet {...sheetProps} returnFocus={ref} />
    </>
  );
}

/** The text inside a React node, trimmed. Screen-reader-only labels
    (`sr-only`) count only with `includeHidden`: by default an icon button
    with one is still icon-only. */
function textOf(node: React.ReactNode, includeHidden = false): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node))
    return node.map((n) => textOf(n, includeHidden)).join(" ").replace(/\s+/g, " ").trim();
  if (isValidElement<{ children?: React.ReactNode; className?: unknown }>(node)) {
    const { className } = node.props;
    if (!includeHidden && typeof className === "string" && /(^|\s)sr-only(\s|$)/.test(className))
      return "";
    return textOf(node.props.children, includeHidden);
  }
  return "";
}
