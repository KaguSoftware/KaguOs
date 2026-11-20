"use client";

import { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { usePopoverSide } from "@/lib/use-popover-side";
import { cn } from "@/lib/utils";

/** Row style for a menu item — the debug board's action menu, reused. */
export const menuItemClass =
  "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:bg-surface hover:text-ink focus-visible:bg-surface focus-visible:text-ink [@media(hover:none)]:py-2.5";

/**
 * A "⋯" action menu: icon trigger + popover, closed by outside tap or Escape.
 *
 * Not ui/dropdown.tsx — that is a value PICKER (a labelled trigger showing the
 * selection, a listbox of options). This is the debug board's action-menu shape
 * (role="menu", MoreHorizontal), with the dropdown's popover skin and its
 * flip-up-near-the-bottom placement.
 *
 * `children` is a render prop so an item can close the menu, or swap the menu
 * body for a small inline form (a report reason, a block confirm).
 */
export function ActionMenu({
  label,
  align = "right",
  triggerClassName,
  popoverClassName,
  children,
}: {
  label: string;
  /** Which edge of the trigger the popover lines up with. */
  align?: "left" | "right";
  triggerClassName?: string;
  popoverClassName?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const side = usePopoverSide(rootRef, open, 220);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node))
        setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        title={label}
        className={cn(
          "rounded-full p-1.5 text-faint transition-[opacity,background-color,color] duration-150 hover:bg-raised hover:text-ink aria-expanded:bg-raised aria-expanded:text-ink",
          triggerClassName
        )}
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={cn(
            "absolute z-20 w-48 animate-pop-in rounded-md border border-line bg-raised/90 p-1 shadow-lg shadow-black/40 backdrop-blur-md",
            align === "right" ? "right-0" : "left-0",
            side === "top"
              ? "bottom-full mb-1 origin-bottom"
              : "top-full mt-1 origin-top",
            popoverClassName
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
