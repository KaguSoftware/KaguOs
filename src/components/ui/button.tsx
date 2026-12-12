"use client";

import { forwardRef, isValidElement } from "react";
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
}: ButtonProps) {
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
 * first tap opens it, its confirm button fires `onConfirm`. The sheet's
 * question is `confirmLabel` ("Really delete?"), and its button reads the
 * button's own text ("Delete sprint"), falling back to "Confirm" for an
 * icon-only button. Callers don't change.
 */
export function ConfirmButton({
  children,
  confirmLabel,
  onConfirm,
  ...props
}: ButtonProps & { confirmLabel?: string; onConfirm: () => void }) {
  const { armed, trigger, sheetProps } = useConfirm(onConfirm, 3000, {
    title: confirmLabel ?? "Are you sure?",
    confirmLabel: textOf(children) || "Confirm",
  });
  const touch = useIsTouch();
  // "Click" is a website word: on a phone the copy says "Tap".
  const label =
    confirmLabel ?? (touch ? "Tap again to confirm" : "Click again to confirm");

  return (
    <>
      <Button
        variant="danger"
        onClick={() => {
          if (armed) haptic("warning");
          trigger();
        }}
        {...props}
      >
        {armed ? label : children}
      </Button>
      <ConfirmSheet {...sheetProps} />
    </>
  );
}

/** The plain text inside a React node (including sr-only labels), trimmed. */
function textOf(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ").replace(/\s+/g, " ").trim();
  if (isValidElement<{ children?: React.ReactNode }>(node)) return textOf(node.props.children);
  return "";
}
