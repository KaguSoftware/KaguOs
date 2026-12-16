import type { SupabaseClient } from "@supabase/supabase-js";
import type { WriteSource } from "../types";

/**
 * Shared bits of the write service. Nothing in src/lib/fin/service imports
 * next/* or "server-only", so every function is testable with a fake `db`.
 */

/** Any Supabase client: the user's RLS client (UI) or the service client (MCP, cron). */
export type FinDb = SupabaseClient;

export type Actor = {
  /** Who. Stamped into created_by / updated_by. null only for the cron (no human). */
  userId: string | null;
  /** How. Stamped into the row's `source`, which the audit trigger copies. */
  source: Exclude<WriteSource, "migration">;
};

export type WriteResult<T> =
  | { ok: true; preview: true; plan: T; warnings?: string[] }
  | { ok: true; preview: false; ids: string[]; record: T; warnings?: string[] }
  | { ok: false; error: string };

export type WriteOptions = { confirm: boolean };

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

export function dbFail(context: string, error: { message?: string } | null | undefined) {
  return fail(`${context}: ${error?.message ?? "database error"}`);
}

/** created_by / updated_by / source for an INSERT. */
export function insertStamp(actor: Actor) {
  return { created_by: actor.userId, updated_by: actor.userId, source: actor.source };
}

/** updated_by / source for an UPDATE (the audit trigger reads both from the row). */
export function updateStamp(actor: Actor) {
  return { updated_by: actor.userId, source: actor.source };
}

/** Today's calendar date in Istanbul (the business timezone), YYYY-MM-DD. */
export function todayIstanbul(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Escape `%`, `_` and `\` so user text is matched literally inside ilike. */
export function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export const UNIQUE_VIOLATION = "23505";
