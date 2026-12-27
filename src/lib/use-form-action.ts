"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import type { ActionResult } from "@/lib/actions/account";

/**
 * Run a form's action without React's automatic reset. React empties every
 * uncontrolled field once a `<form action={fn}>` action finishes, even when the
 * server refused the submit, so one error would wipe everything typed.
 *
 * Call it from onSubmit and keep `action={dispatch}` on the form as well: with
 * the event prevented React only tracks the pending state (useFormStatus still
 * works), and a submit made before hydration is still replayed.
 */
export function submitKeepingFields(
  event: FormEvent<HTMLFormElement>,
  dispatch: (data: FormData) => void
) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  startTransition(() => dispatch(data));
}

/** useActionState for a plain form: a refusal keeps the fields, a success resets them. */
export function useFormAction(
  action: (prev: ActionResult, data: FormData) => Promise<ActionResult>
) {
  const [result, dispatch, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (result?.ok) ref.current?.reset();
  }, [result]);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => submitKeepingFields(event, dispatch);
  return [result, { ref, action: dispatch, onSubmit }, pending] as const;
}
