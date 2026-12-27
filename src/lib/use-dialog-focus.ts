"use client";

import { useEffect, useState, type RefObject } from "react";

/** Each mounted sheet panel → how to find the element focus returns to when
    it closes. A dialog opened from inside a sheet inherits this as its
    fallback, since that sheet has often closed by then. */
export const restoreTargets = new WeakMap<HTMLElement, () => HTMLElement | null>();

/** Still on the page, focusable in principle, and not inside a sheet that is
    on its way out (focus there would be lost again a moment later). */
export function usableTarget(el: HTMLElement | null): el is HTMLElement {
  return (
    !!el &&
    el.isConnected &&
    el !== document.body &&
    !el.closest('[data-sheet-panel][data-state="closing"]')
  );
}

/** A field that raises the on-screen keyboard when focused. */
export function isTextField(el: Element) {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !["button", "checkbox", "radio", "range", "color", "file", "submit", "reset", "image", "hidden"].includes(el.type);
}

function focusables(root: HTMLElement) {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex], [contenteditable="true"]'
    )
  ).filter((el) => el.tabIndex >= 0 && !el.closest("[inert]") && el.getClientRects().length > 0);
}

/** Call on a Tab keydown: keeps focus cycling inside `root`. */
export function trapTab(
  event: { shiftKey: boolean; preventDefault: () => void },
  root: HTMLElement
) {
  const items = focusables(root);
  const active = document.activeElement;
  if (items.length === 0) {
    event.preventDefault();
    root.focus();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const outside = !root.contains(active);
  if (event.shiftKey ? outside || active === first || active === root : outside || active === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

/**
 * Hand focus back after a dialog closes, but only if it's still the dialog's to
 * give (inside it, or lost to <body> when it unmounted): a handler that moved
 * focus somewhere on purpose keeps it. On touch, never a text field, which
 * would raise the keyboard.
 */
export function restoreFocus(root: HTMLElement | null, target: HTMLElement | null) {
  const now = document.activeElement;
  if (now && now !== document.body && !root?.contains(now)) return;
  if (!target || (window.matchMedia("(hover: none)").matches && isTextField(target))) return;
  target.focus({ preventScroll: true });
}

/** Open dialogs in opening order; only the last one traps Tab. */
const openDialogs: HTMLElement[] = [];

/**
 * Keyboard focus for a modal that isn't a Sheet: moves it in on open (unless a
 * child autofocused), keeps Tab inside, and returns it to the opener on close.
 * `ref` is the element with role="dialog"; give it tabIndex={-1} and
 * data-no-ring, since it takes the focus itself.
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, open: boolean) {
  // Read while rendering the opening, before the commit: by the time an effect
  // runs, a child's autoFocus has already replaced the opener.
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && typeof document !== "undefined") {
      setOpener(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    }
  }

  useEffect(() => {
    const root = ref.current;
    if (!open || !root) return;
    const host = opener?.closest<HTMLElement>("[data-sheet-panel]");
    const inherited = host ? restoreTargets.get(host) : undefined;

    openDialogs.push(root);
    if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });

    function onKey(event: KeyboardEvent) {
      if (event.key !== "Tab" || event.defaultPrevented || openDialogs.at(-1) !== root) return;
      // A Sheet always sits above these dialogs and traps Tab itself.
      if (document.querySelector('[data-sheet-panel][data-state="open"]')) return;
      const modal = document.activeElement?.closest('[aria-modal="true"]');
      if (modal && modal !== root) return;
      trapTab(event, root!);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      openDialogs.splice(openDialogs.indexOf(root), 1);
      restoreFocus(root, usableTarget(opener) ? opener : (inherited?.() ?? null));
    };
  }, [open, opener, ref]);
}
