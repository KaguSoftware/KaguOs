"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { updateName, updatePassword } from "@/lib/actions/account";
import type { ActionResult } from "@/lib/action-result";
import { Button, SubmitButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { ListCell } from "@/components/ui/list-cell";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { useFormAction } from "@/lib/use-form-action";
import { cn } from "@/lib/utils";

/**
 * Both forms are rendered by two pages: the teammate account page, which has
 * no locale and never will, and the client portal's, which does. So `labels`
 * is OPTIONAL and defaults to the English these forms have always shown —
 * the teammate page keeps compiling untouched and renders byte-identically,
 * and the portal page passes a bundle of already-resolved strings. A client
 * component can't take the Dict itself (it's a server-only object), which is
 * the same reason PortalNavLabels exists.
 */
export type NameFormLabels = {
  fullName: string;
  placeholder: string;
  save: string;
};

export type PasswordFormLabels = {
  currentPassword: string;
  newPassword: string;
  repeat: string;
  submit: string;
};

const NAME_LABELS_EN: NameFormLabels = {
  fullName: "Full name",
  placeholder: "Your name",
  save: "Save name",
};

const PASSWORD_LABELS_EN: PasswordFormLabels = {
  currentPassword: "Current password",
  newPassword: "New password",
  repeat: "Repeat new password",
  submit: "Change password",
};

/**
 * `result.message` arrives already in the reader's language: the server action
 * reads the locale cookie itself (lib/actions/account.ts), so there is nothing
 * to translate on this side.
 */
function ResultNote({ result }: { result: ActionResult }) {
  if (!result) return null;
  return (
    <p
      role="status"
      className={cn("text-[calc(13px*var(--text-scale,1))]", result.ok ? "text-primary-dim" : "text-danger")}
    >
      {result.message}
    </p>
  );
}

/* The fields, shared by the desktop panels (NameForm / PasswordForm) and the
   phone's sheets (NameCell / PasswordCell) below. The id is a parameter
   because both trees are in the DOM at once on the team account page (CSS
   shows one per breakpoint), and a <label for> resolves to the FIRST element
   with that id: the sheet's labels would otherwise point at the hidden
   desktop inputs. The `name`s stay the same, so the server actions don't
   change. */
function NameField({
  id,
  currentName,
  labels,
  errorId,
  invalid,
}: {
  id: string;
  currentName: string | null;
  labels: NameFormLabels;
  /** The sheet's error line, for aria-describedby. */
  errorId?: string;
  invalid?: boolean;
}) {
  return (
    <Field label={labels.fullName} htmlFor={id}>
      <Input
        id={id}
        name="full_name"
        aria-invalid={invalid || undefined}
        aria-describedby={errorId}
        defaultValue={currentName ?? ""}
        maxLength={80}
        required
        placeholder={labels.placeholder}
      />
    </Field>
  );
}

function PasswordFields({
  ids,
  labels,
  errorId,
  invalid,
}: {
  ids: [string, string, string];
  labels: PasswordFormLabels;
  /** The sheet's error line, for aria-describedby. A refusal can be about
      any field (wrong, too short, or not matching), so all point at it. */
  errorId?: string;
  invalid?: boolean;
}) {
  return (
    <>
      <Field label={labels.currentPassword} htmlFor={ids[0]}>
        <Input
          id={ids[0]}
          name="current"
          aria-invalid={invalid || undefined}
          aria-describedby={errorId}
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <Field label={labels.newPassword} htmlFor={ids[1]}>
        <Input
          id={ids[1]}
          name="password"
          aria-invalid={invalid || undefined}
          aria-describedby={errorId}
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </Field>
      <Field label={labels.repeat} htmlFor={ids[2]}>
        <Input
          id={ids[2]}
          name="confirm"
          aria-invalid={invalid || undefined}
          aria-describedby={errorId}
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </Field>
    </>
  );
}

export function NameForm({
  currentName,
  labels = NAME_LABELS_EN,
}: {
  currentName: string | null;
  labels?: NameFormLabels;
}) {
  const [result, form] = useFormAction(updateName);

  return (
    <form {...form} className="space-y-4 p-4">
      <NameField id="full_name" currentName={currentName} labels={labels} />
      <div className="flex items-center gap-3">
        <SubmitButton>{labels.save}</SubmitButton>
        <ResultNote result={result} />
      </div>
    </form>
  );
}

export function PasswordForm({
  labels = PASSWORD_LABELS_EN,
}: {
  labels?: PasswordFormLabels;
}) {
  const [result, form] = useFormAction(updatePassword);

  return (
    <form {...form} className="space-y-4 p-4">
      <PasswordFields ids={["current_password", "password", "confirm"]} labels={labels} />
      <div className="flex items-center gap-3">
        <SubmitButton>{labels.submit}</SubmitButton>
        <ResultNote result={result} />
      </div>
    </form>
  );
}

/* ───────────────────────────── Phone cells ───────────────────────────── */

/**
 * One row of the phone's grouped Account list that opens a sheet holding a
 * form: the same fields and the same server action as the desktop panel, with
 * a full-width Save pinned in the sheet's footer (it submits the form through
 * `form=`, since the footer sits outside it). A successful save closes the
 * sheet and says so in a toast; a refusal stays in the sheet, under the
 * fields.
 *
 * Nothing is focused on open: the sheet takes focus itself, so the keyboard
 * comes up when the field is tapped, not uninvited.
 *
 * `session` remounts the sheet's form on every open, so a refusal from the
 * last attempt (and the action state holding it) doesn't greet the next one.
 */
function useSheetSession() {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  return {
    open,
    session,
    show: () => {
      setSession((n) => n + 1);
      setOpen(true);
    },
    hide: () => setOpen(false),
  };
}

function SheetSave({
  formId,
  pending,
  children,
}: {
  formId: string;
  pending: boolean;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="submit"
      form={formId}
      variant="primary"
      disabled={pending}
      aria-busy={pending}
      className="w-full text-base"
    >
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}

/** A refusal, under the fields. The live region is mounted empty with the
    sheet and filled when a save is refused: VoiceOver often skips a region
    that appears already filled. Empty, it takes no space. */
function SheetError({ id, result }: { id: string; result: ActionResult }) {
  return (
    <p
      id={id}
      role="alert"
      className="mt-3 text-[calc(13px*var(--text-scale,1))] text-danger empty:mt-0"
    >
      {result && !result.ok ? result.message : null}
    </p>
  );
}

export function NameCell({
  currentName,
  title = "Name",
  labels = NAME_LABELS_EN,
}: {
  currentName: string | null;
  title?: string;
  labels?: NameFormLabels;
}) {
  const s = useSheetSession();
  return (
    <>
      <ListCell
        title={title}
        trailing={
          currentName ? (
            <span className="max-w-[45vw] truncate">{currentName}</span>
          ) : undefined
        }
        chevron
        onClick={s.show}
      />
      <NameSheet
        key={s.session}
        open={s.open}
        onClose={s.hide}
        title={title}
        currentName={currentName}
        labels={labels}
      />
    </>
  );
}

function NameSheet({
  open,
  onClose,
  title,
  currentName,
  labels,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  currentName: string | null;
  labels: NameFormLabels;
}) {
  const formId = useId();
  const errorId = useId();
  const toast = useToast();
  const [result, form, pending] = useFormAction(
    async (prev: ActionResult, formData: FormData) => {
      const next = await updateName(prev, formData);
      if (next?.ok) {
        onClose();
        toast.success(next.message);
      }
      return next;
    }
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      dismissible={!pending}
      footer={
        <SheetSave formId={formId} pending={pending}>
          {labels.save}
        </SheetSave>
      }
    >
      <form id={formId} {...form} className="pb-2">
        <NameField
          id="full_name_sheet"
          currentName={currentName}
          labels={labels}
          errorId={errorId}
          invalid={result?.ok === false}
        />
        <SheetError id={errorId} result={result} />
      </form>
    </Sheet>
  );
}

export function PasswordCell({
  title = "Password",
  labels = PASSWORD_LABELS_EN,
}: {
  title?: string;
  labels?: PasswordFormLabels;
}) {
  const s = useSheetSession();
  return (
    <>
      <ListCell title={title} chevron onClick={s.show} />
      <PasswordSheet
        key={s.session}
        open={s.open}
        onClose={s.hide}
        title={title}
        labels={labels}
      />
    </>
  );
}

function PasswordSheet({
  open,
  onClose,
  title,
  labels,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  labels: PasswordFormLabels;
}) {
  const formId = useId();
  const errorId = useId();
  const toast = useToast();
  const [result, form, pending] = useFormAction(
    async (prev: ActionResult, formData: FormData) => {
      const next = await updatePassword(prev, formData);
      if (next?.ok) {
        onClose();
        toast.success(next.message);
      }
      return next;
    }
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      dismissible={!pending}
      footer={
        <SheetSave formId={formId} pending={pending}>
          {labels.submit}
        </SheetSave>
      }
    >
      <form id={formId} {...form} className="pb-2">
        <div className="space-y-3">
          <PasswordFields
            ids={["current_password_sheet", "password_sheet", "confirm_sheet"]}
            labels={labels}
            errorId={errorId}
            invalid={result?.ok === false}
          />
        </div>
        <SheetError id={errorId} result={result} />
      </form>
    </Sheet>
  );
}
