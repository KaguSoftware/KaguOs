/**
 * What a server action answers with. Safe to import from anywhere: client
 * components read these, server actions build them.
 */
export type ActionResult = {
  ok: boolean;
  message: string;
  /**
   * Id of the row a create action just inserted. Optional, and only set by the
   * actions whose forms need to do something with the new row before
   * navigating away — the debug create form attaches staged screenshots, which
   * can't be uploaded earlier because they need a task_id to belong to.
   */
  id?: string;
} | null;

/** A refusal. Narrower than ActionResult so guards can hand it straight back. */
export type ActionFailure = { ok: false; message: string };

/**
 * The one way an action says no. Takes a sentence, or a Supabase error as it
 * came back, so what a person sees for a database failure is decided here.
 */
export function fail(reason: string | { message: string }): ActionFailure {
  return { ok: false, message: typeof reason === "string" ? reason : reason.message };
}
