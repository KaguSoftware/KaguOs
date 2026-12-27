"use client";

import {
  createContext,
  useActionState,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { ActionResult } from "@/lib/actions/account";
import { Button, SubmitButton } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { isTextField, useDialogFocus } from "@/lib/use-dialog-focus";
import { submitKeepingFields } from "@/lib/use-form-action";
import { useScrollLock } from "@/lib/use-scroll-lock";
import { isTouchDevice } from "@/lib/use-touch";
import { CURRENT_ACCENT } from "@/lib/section-accent";
import { AccentRule, RiseText } from "@/components/ui/rise-text";

/*
 * PHONE vs DESKTOP. From md up every surface here is exactly what it was. On a
 * phone they follow the iOS modal pattern:
 *
 * - A bar at the top with Cancel (leading) and the title (centred). For
 *   CreatePage that's the shell's nav bar: a fixed slot over it, the same
 *   mechanism PageHeader uses (see components/shell/page-header.tsx), so the
 *   bar's material, height and safe-area inset are the nav bar's own. For
 *   CreateOverlay, which covers the nav bar, it's a sticky bar of its own.
 *   The 30px display title, its accent rule and the 28px X leave the flow;
 *   the hint stays as a small line.
 * - The CreateForm inside pins its submit row to the bottom of the screen:
 *   a full-width 50px primary button, above the tab bar (CreatePage) or the
 *   home indicator (CreateOverlay). It's `position: sticky`, not fixed, so
 *   once the form is scrolled to its end the row sits in its own place in
 *   the flow and never covers the last field. While the on-screen keyboard
 *   is up (`html[data-kb-open]`, use-keyboard-inset.ts) it un-pins and stays
 *   at the end of the form: pinned above the keyboard it would hide the very
 *   field being typed into, and the keyboard's return key submits anyway.
 *   The empty-fields warning replaces the button inside the same pinned row,
 *   so it shows up right where the tap was.
 * - The form's own Cancel button is hidden there (the top bar has it).
 * - No auto-focus on touch: a field that grabs focus as the surface opens is
 *   blurred again before paint, so the keyboard doesn't cover the form
 *   uninvited (spec §7). Screens should still drop `autoFocus` on touch.
 * - One 16px gutter, like every other phone screen.
 *
 * "Phone" is below md. CreatePage's bar exists only inside the team shell
 * (`[data-shell=app]`, the (app) layout), like PageHeader's.
 */

/** Which surface a CreateForm sits in; its submit row pins to match. */
const CreateSurface = createContext<"page" | "overlay" | null>(null);

/** Classes that hide desktop-only header pieces on a phone. */
const PHONE_HIDDEN = {
  /** CreatePage: only where the nav bar slot replaces them (team shell). */
  page: "max-md:in-data-[shell=app]:hidden",
  overlay: "max-md:hidden",
} as const;

/**
 * A create surface's title — display type, like PageHeader, so arriving from
 * a 48px list page onto its "New …" form isn't a drop to 22px. Mixed case:
 * "New project" is sentence text, not a fixed label. On a phone the title
 * lives in the top bar instead and only the hint is left here.
 */
function CreateTitle({
  title,
  hint,
  surface,
}: {
  title: string;
  hint?: string;
  surface: "page" | "overlay";
}) {
  const phoneHidden = PHONE_HIDDEN[surface];
  return (
    <div className={cn("min-w-0", !hint && phoneHidden)}>
      <div className={phoneHidden}>
        <h1 className="text-[calc(30px*var(--text-scale,1))] leading-[1.02] font-semibold tracking-[-0.04em] md:text-[calc(40px*var(--text-scale,1))]">
          <RiseText>{title}</RiseText>
        </h1>
        <AccentRule color={CURRENT_ACCENT} />
      </div>
      {hint && (
        <p
          className={cn(
            "mt-3 text-sm text-muted",
            surface === "page" ? "max-md:in-data-[shell=app]:mt-0" : "max-md:mt-0"
          )}
        >
          {hint}
        </p>
      )}
    </div>
  );
}

/** The phone top bar's Cancel: text, 44px tall, pressed state. */
const barButton =
  "chrome pressable pointer-events-auto h-11 shrink-0 rounded-full px-3 text-[calc(16px*var(--text-scale,1))] text-ink";

/** The phone top bar's title: one line, centred clear of a button either side. */
function BarTitle({ title, as: Tag }: { title: string; as: "h1" | "h2" }) {
  return (
    <div className="pointer-events-none absolute inset-x-[5.75rem] bottom-0 flex h-11 items-center justify-center">
      <Tag className="truncate text-[calc(16px*var(--text-scale,1))] font-semibold tracking-tight text-ink">
        {title}
      </Tag>
    </div>
  );
}

/**
 * On touch, undo an `autoFocus` inside `ref` the moment the surface opens.
 * React focuses an autoFocus field while committing, before its parents'
 * layout effects run, so blurring here happens before the first paint and
 * the keyboard never comes up. The keyboard-inset store
 * (assistant/use-keyboard-inset.ts) decides its "keyboard is coming" guess a
 * microtask after focusin and only if the field still has focus, so this
 * blur, in the same commit, also keeps the composers from jumping for a frame.
 */
function useNoAutoFocusOnTouch(ref: RefObject<HTMLElement | null>, active: boolean) {
  useLayoutEffect(() => {
    if (!active || !isTouchDevice()) return;
    const el = document.activeElement;
    if (el instanceof HTMLElement && ref.current?.contains(el) && isTextField(el)) el.blur();
  }, [active, ref]);
}

/**
 * The one way to add things in KaguOs: a spacious, focused create surface.
 * No required fields — on submit, empty fields are listed in a confirm step
 * ("Title and Details are empty. Submit anyway?"). If the server refuses the
 * submit, everything typed stays in the fields.
 *
 * Inside a CreatePage or CreateOverlay its submit row pins to the bottom on a
 * phone (see the top of this file); used anywhere else it's unchanged.
 */
export function CreateForm({
  action,
  fieldLabels,
  submitLabel,
  onCancel,
  onDone,
  children,
}: {
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>;
  /** name → human label; these are checked for emptiness on submit */
  fieldLabels: Record<string, string>;
  submitLabel: string;
  onCancel?: () => void;
  /** Runs after a successful submit; receives the action's result (e.g. a new row's id). */
  onDone?: (result: NonNullable<ActionResult>) => void;
  children: React.ReactNode;
}) {
  const surface = useContext(CreateSurface);
  const pinned = surface !== null;
  const [result, formAction] = useActionState(action, null);
  const [emptyWarning, setEmptyWarning] = useState<string[] | null>(null);
  const confirmedRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const anywayRef = useRef<HTMLButtonElement>(null);
  const toast = useToast();
  const seen = useRef<ActionResult>(null);

  // A fresh successful result clears the warning. During render, not in the
  // effect below (react-hooks/set-state-in-effect): the effect would paint
  // one frame of the old warning first.
  const [seenResult, setSeenResult] = useState(result);
  if (seenResult !== result) {
    setSeenResult(result);
    if (result?.ok) setEmptyWarning(null);
  }

  useEffect(() => {
    // Only react to a fresh result object, so re-renders don't re-toast.
    if (!result || result === seen.current) return;
    seen.current = result;
    if (result.ok) {
      formRef.current?.reset();
      confirmedRef.current = false;
      if (result.message) toast.success(result.message);
      onDone?.(result);
    } else {
      toast.error(result.message);
      // The pressed button was disabled or replaced while the submit ran, which
      // drops focus to <body>. Hand it back, unless it has moved on since.
      if (document.activeElement === document.body) {
        submitRef.current?.focus({ preventScroll: true });
      }
    }
  }, [result, onDone, toast]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      submitKeepingFields(event, formAction);
      // Not flushSync: React still reads the pressed button after this handler
      // (new FormData(form, submitter)), which throws once it has unmounted,
      // and the pending state would be lost with it.
      setEmptyWarning(null);
      return;
    }
    const data = new FormData(event.currentTarget);
    const empties = Object.entries(fieldLabels)
      .filter(([name]) => {
        const value = data.get(name);
        if (value instanceof File) return value.size === 0;
        return !String(value ?? "").trim();
      })
      .map(([, label]) => label);
    if (empties.length > 0) {
      event.preventDefault();
      // The warning replaces the button that was just pressed, so focus has to
      // move with it, or it falls to <body>.
      flushSync(() => setEmptyWarning(empties));
      anywayRef.current?.focus();
      return;
    }
    submitKeepingFields(event, formAction);
  }

  /** Put the submit row back, with focus on it: the pressed button unmounts. */
  function keepEditing() {
    flushSync(() => setEmptyWarning(null));
    submitRef.current?.focus();
  }

  const warningText =
    emptyWarning && emptyWarning.length > 0
      ? `${emptyWarning.join(" and ")} ${emptyWarning.length === 1 ? "is" : "are"} empty. Are you sure you want to submit?`
      : null;

  return (
    <form ref={formRef} action={formAction} onSubmit={handleSubmit} className="space-y-5">
      {children}

      <div
        className={cn(
          pinned && [
            "max-md:sticky max-md:z-10 max-md:-mx-4 max-md:bg-bg max-md:px-4 max-md:pt-3",
            // A short fade above the row, so fields scroll under it softly
            // rather than being cut by a hard edge.
            "max-md:before:pointer-events-none max-md:before:absolute max-md:before:inset-x-0 max-md:before:bottom-full max-md:before:h-4 max-md:before:bg-linear-to-t max-md:before:from-bg max-md:before:to-transparent",
            // Keyboard up: back into the flow (see the top of this file).
            "[[data-kb-open]_&]:static [[data-kb-open]_&]:before:hidden",
          ],
          surface === "page" && "max-md:bottom-[var(--tabbar-h)] max-md:pb-3",
          surface === "overlay" &&
            "max-md:bottom-0 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))] [[data-kb-open]_&]:pb-3"
        )}
      >
        {warningText ? (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber/30 bg-amber/10 px-3 py-2.5">
            <p role="alert" className="text-[calc(13px*var(--text-scale,1))] text-amber">
              {warningText}
            </p>
            <div className={cn("flex gap-2", pinned && "max-md:w-full")}>
              <Button
                ref={anywayRef}
                type="submit"
                variant="primary"
                size="sm"
                className={cn(pinned && "max-md:min-h-11 max-md:flex-1 max-md:text-base")}
                onKeyDown={(event) => {
                  // The Enter that brought the warning up is still held down:
                  // its repeats must not answer the question.
                  if (event.repeat) event.preventDefault();
                }}
                onClick={() => {
                  // No state change here — a re-render before the submit event
                  // would swallow the click. handleSubmit clears the warning.
                  confirmedRef.current = true;
                }}
              >
                Submit anyway
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(pinned && "max-md:min-h-11 max-md:flex-1 max-md:text-base")}
                onClick={keepEditing}
              >
                Keep editing
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <SubmitButton
              ref={submitRef}
              className={cn(pinned && "max-md:min-h-[50px] max-md:flex-1 max-md:text-base")}
            >
              {submitLabel}
            </SubmitButton>
            {onCancel && (
              <Button
                type="button"
                variant="ghost"
                className={cn(pinned && "max-md:hidden")}
                onClick={onCancel}
              >
                Cancel
              </Button>
            )}
          </div>
        )}
      </div>
    </form>
  );
}

/**
 * Full-page create surface for routes: back affordance + generous column.
 *
 * On a phone (team shell) the nav bar shows Cancel and the title, and a
 * CreateForm inside pins its submit button to the bottom; see the top of this
 * file. Cancel goes back, like the desktop X.
 */
export function CreatePage({
  title,
  hint,
  wide = false,
  closeLabel = "Cancel",
  children,
}: {
  title: string;
  hint?: string;
  /** Composer-style surfaces (multi-section builders) get a wider column. */
  wide?: boolean;
  /**
   * The phone top bar's leading button. Default "Cancel"; pass "Done" for a
   * surface whose changes apply as they're made (nothing to cancel).
   */
  closeLabel?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  useNoAutoFocusOnTouch(rootRef, true);
  return (
    <CreateSurface.Provider value="page">
      <div ref={rootRef} className={cn("mx-auto", wide ? "max-w-2xl" : "max-w-xl")}>
        {/* The nav-bar slot (phone, team shell only), as in PageHeader.
            `data-nav-back` tells the shell this is a pushed screen, so the
            Build/Business switcher steps aside, as it does under a back
            chevron. */}
        <div
          data-nav-slot
          className="chrome pointer-events-none fixed inset-x-0 top-0 z-[21] hidden h-[calc(2.75rem+env(safe-area-inset-top))] items-center pt-[env(safe-area-inset-top)] pl-[max(0.25rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] max-md:in-data-[shell=app]:flex"
        >
          <button type="button" data-nav-back onClick={() => router.back()} className={barButton}>
            {closeLabel}
          </button>
          <BarTitle title={title} as="h1" />
        </div>
        <div
          className={cn(
            "mb-8 flex items-start justify-between gap-3",
            hint ? "max-md:in-data-[shell=app]:mb-5" : "max-md:in-data-[shell=app]:mb-0"
          )}
        >
          <CreateTitle title={title} hint={hint} surface="page" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            aria-label="Close"
            className={PHONE_HIDDEN.page}
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>
        {children}
      </div>
    </CreateSurface.Provider>
  );
}

/**
 * Fullscreen overlay create surface for sub-items (goals, resources, …).
 *
 * On a phone: a sticky top bar with Cancel and the title, the 16px gutter,
 * and a CreateForm inside pins its submit button to the bottom above the home
 * indicator; see the top of this file. The page behind is scroll-locked, Tab
 * stays inside, and closing gives focus back to whatever opened it.
 */
export function CreateOverlay({
  title,
  hint,
  open,
  onClose,
  closeLabel = "Cancel",
  children,
}: {
  title: string;
  hint?: string;
  open: boolean;
  onClose: () => void;
  /**
   * The phone top bar's leading button. Default "Cancel"; pass "Done" for a
   * surface whose changes apply as they're made (an ordering or settings
   * overlay with no form to submit).
   */
  closeLabel?: string;
  children: React.ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  useScrollLock(open);
  useNoAutoFocusOnTouch(rootRef, open);
  useDialogFocus(rootRef, open);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      // Already used by something on top (a sheet, an open picker): not ours.
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <CreateSurface.Provider value="overlay">
      <div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-no-ring
        className="fixed inset-0 z-40 overflow-y-auto outline-none overscroll-contain bg-bg pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] max-md:pb-0 max-md:pt-0"
      >
        {/* Phone top bar. It carries the top inset itself, so its material
            runs up under the status bar like the nav bar's. */}
        <div className="chrome sticky top-0 z-20 border-b border-line/70 bg-surface/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 md:hidden">
          <div className="relative flex h-11 items-center px-1">
            <button type="button" onClick={onClose} className={barButton}>
              {closeLabel}
            </button>
            <BarTitle title={title} as="h2" />
          </div>
        </div>
        <div className="mx-auto max-w-xl animate-overlay-in px-6 py-10 md:py-16 max-md:px-4 max-md:pt-4 max-md:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div
            className={cn(
              "mb-8 flex items-start justify-between gap-3",
              hint ? "max-md:mb-5" : "max-md:mb-0"
            )}
          >
            <CreateTitle title={title} hint={hint} surface="overlay" />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label="Close"
              className={PHONE_HIDDEN.overlay}
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
          {children}
        </div>
      </div>
    </CreateSurface.Provider>
  );
}
