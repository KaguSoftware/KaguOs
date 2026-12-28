import "server-only";
import { fail, type ActionFailure } from "@/lib/action-result";
import {
  blockIfReadOnly,
  getSessionContext,
  requireAdmin,
  type SessionContext,
} from "@/lib/data/session";
import { blockIfNotFinance } from "@/lib/fin/access";
import type { Section } from "@/lib/types";

/**
 * The first line of a mutating server action. Each guard answers with either a
 * refusal to return as-is, or the session to work with:
 *
 *   const { stop, ctx } = await sectionWrite("work");
 *   if (stop) return stop;
 *
 * A plain module, not a "use server" one: everything exported from those
 * becomes an endpoint the browser can call.
 */
export type Guarded =
  | { stop: ActionFailure; ctx: null }
  | { stop: null; ctx: SessionContext };

/** Someone who may change things in `section`. */
export async function sectionWrite(section: Section): Promise<Guarded> {
  const stop = await blockIfReadOnly(section);
  return stop ? { stop, ctx: null } : { stop: null, ctx: await getSessionContext() };
}

/** An admin working in `section`. A non-admin is redirected home, as on pages. */
export async function sectionAdmin(section: Section): Promise<Guarded> {
  const stop = await blockIfReadOnly(section);
  return stop ? { stop, ctx: null } : { stop: null, ctx: await requireAdmin() };
}

/** A member of the private finance section (`fin_members`). */
export async function financeWrite(): Promise<Guarded> {
  const stop = await blockIfNotFinance();
  return stop
    ? { stop: fail(stop.error), ctx: null }
    : { stop: null, ctx: await getSessionContext() };
}
