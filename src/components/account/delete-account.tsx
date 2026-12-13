"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { Loader2 } from "lucide-react";
import { deleteMyAccount } from "@/lib/actions/account";
import { ConfirmButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { ListCell } from "@/components/ui/list-cell";
import { Sheet } from "@/components/ui/sheet";
import { haptic } from "@/lib/native-bridge";
import { buttonClasses } from "@/lib/utils";

/**
 * Strings resolved on the server by whichever account page renders this (the
 * team page from dict("en"), the portal from its cookie's locale) — a client
 * component can't read the dictionary itself. Same shape as account-forms.tsx.
 */
export type DeleteAccountLabels = {
  intro: string;
  details: string;
  password: string;
  button: string;
  /** A question naming the account; the desktop armed label and every
      confirm sheet's title. */
  confirm: string;
  /** One line of consequence under that title. Optional: without it the
      sheet shows the title alone. */
  consequence?: string;
  /** The confirm sheet's second button ("Cancel"). */
  cancel: string;
  /** The confirm sheet's screen-reader close control ("Close"). */
  close: string;
};

/**
 * Self-service account deletion (App Store / Google Play requirement).
 *
 * The password re-check and the two-step ConfirmButton are the two brakes. On
 * success the action redirects to /login?deleted=1, so the only result this
 * component ever renders is a refusal.
 */
export function DeleteAccountForm({ labels }: { labels: DeleteAccountLabels }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const errorId = useId();

  return (
    <div className="space-y-4 p-4">
      <p className="text-[calc(13px*var(--text-scale,1))] text-muted">
        {labels.intro}{" "}
        {/* Touch: an inline-block with 14px of padding above and below (and
            the same negative margin, so the paragraph's lines don't move)
            turns a 13px line of text into a 44px+ target. */}
        <Link
          href="/delete-account"
          className="pressable text-ink underline underline-offset-4 hover:text-primary-dim touch:inline-block touch:-my-3.5 touch:py-3.5"
        >
          {labels.details}
          <LinkPending />
        </Link>
      </p>
      <Field label={labels.password} htmlFor="delete_password">
        <Input
          id="delete_password"
          name="delete_password"
          type="password"
          autoComplete="current-password"
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          value={password}
          onChange={(e) => {
            setPassword(e.currentTarget.value);
            setError(null);
          }}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <ConfirmButton
          confirmLabel={labels.confirm}
          sheetTitle={labels.confirm}
          sheetMessage={labels.consequence}
          sheetCancelLabel={labels.cancel}
          sheetCloseLabel={labels.close}
          disabled={pending || !password}
          aria-busy={pending}
          onConfirm={() => {
            setError(null);
            startTransition(async () => {
              const result = await deleteMyAccount(password);
              if (result && !result.ok) setError(result.message);
            });
          }}
        >
          {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
          {labels.button}
        </ConfirmButton>
        {/* Mounted empty and filled on a refusal: VoiceOver often skips a
            live region that appears already filled. */}
        <p id={errorId} role="alert" className="text-[calc(13px*var(--text-scale,1))] text-danger">
          {error}
        </p>
      </div>
    </div>
  );
}

/**
 * The phone's version: the last row of the Account list, red, opening a
 * confirm sheet that names the consequence (the same `intro`), asks for the
 * password and holds the one destructive button. The sheet IS the second
 * brake, so its button deletes straight away rather than arming first.
 *
 * Nothing is focused on open, so the keyboard waits for a tap on the field.
 * The password is dropped whenever the sheet closes.
 */
export function DeleteAccountCell({
  labels,
  title,
}: {
  labels: DeleteAccountLabels;
  /** The row's words, e.g. "Delete account". */
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const errorId = useId();

  function close() {
    setOpen(false);
    setPassword("");
    setError(null);
  }

  return (
    <>
      <ListCell title={title} destructive chevron onClick={() => setOpen(true)} />
      <Sheet
        open={open}
        onClose={close}
        title={labels.confirm}
        closeLabel={labels.close}
        dismissible={!pending}
        className="md:max-w-sm"
        footer={
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={pending || !password}
              aria-busy={pending || undefined}
              onClick={() => {
                haptic("warning");
                setError(null);
                startTransition(async () => {
                  const result = await deleteMyAccount(password);
                  if (result && !result.ok) setError(result.message);
                });
              }}
              className={buttonClasses(
                "danger",
                "md",
                "w-full bg-danger/10 text-base font-medium"
              )}
            >
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {labels.button}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={close}
              className={buttonClasses("outline", "md", "w-full text-base")}
            >
              {labels.cancel}
            </button>
          </div>
        }
      >
        <div className="pb-2">
          <div className="space-y-4">
            <p className="text-[calc(15px*var(--text-scale,1))] text-muted">
              {labels.intro}{" "}
              <Link
                href="/delete-account"
                className="pressable text-ink underline underline-offset-4 touch:inline-block touch:-my-3.5 touch:py-3.5"
              >
                {labels.details}
                <LinkPending />
              </Link>
            </p>
            <Field label={labels.password} htmlFor="delete_password_sheet">
              <Input
                id="delete_password_sheet"
                type="password"
                autoComplete="current-password"
                aria-invalid={error ? true : undefined}
                aria-describedby={errorId}
                value={password}
                onChange={(e) => {
                  setPassword(e.currentTarget.value);
                  setError(null);
                }}
              />
            </Field>
          </div>
          {/* Mounted empty with the sheet and filled on a refusal (VoiceOver
              often skips a live region that appears already filled). Empty,
              it takes no space. */}
          <p
            id={errorId}
            role="alert"
            className="mt-4 text-[calc(13px*var(--text-scale,1))] text-danger empty:mt-0"
          >
            {error}
          </p>
        </div>
      </Sheet>
    </>
  );
}
