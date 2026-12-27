import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * The one door from the API to the database: public.api_run (0102). It looks up
 * the key's owner and scopes again and runs the statement as that person, so
 * nothing here decides who may do what.
 */

let cached: SupabaseClient | null = null;
/** The service-role client. Used only by /api/mcp and /api/v1. */
export function apiDb(): SupabaseClient {
  cached ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return cached;
}

export type ApiOp = "catalog" | "list" | "create" | "update" | "delete" | "call";
export type ApiOutcome = { ok: true; data: unknown } | { ok: false; status: number; message: string };

/** Database error codes that mean something to a caller. */
const STATUS: Record<string, number> = {
  "42501": 403, // insufficient_privilege, and a row policy's refusal
  "42P01": 404, // undefined_table
  "42883": 404, // undefined_function: no such action, or wrong arguments
  P0002: 404, // no_data_found
  "42703": 400, // undefined_column
  "22023": 400, // invalid_parameter_value
  "22P02": 400, // not a uuid, date, number…
  "22007": 400,
  "22008": 400,
  "23502": 400, // a required value is missing
  "23503": 409,
  "23505": 409,
  "23514": 400, // a rule of the table or of an action
  "57014": 504,
};

/** A failure as a status and a sentence. Anything unforeseen stays in the log. */
export function explain(error: { code?: string; message: string }): { status: number; message: string } {
  const status = STATUS[error.code ?? ""];
  if (!status) return { status: 500, message: "Something went wrong on the server." };
  if (/row-level security/.test(error.message))
    return { status: 403, message: "The key's owner may not do that." };
  return { status, message: error.message };
}

export async function runApi(
  db: SupabaseClient,
  keyId: string,
  op: ApiOp,
  target?: string,
  args: Record<string, unknown> = {}
): Promise<ApiOutcome> {
  const { data, error } = await db.rpc("api_run", {
    p_key: keyId,
    p_op: op,
    p_target: target ?? null,
    p_args: args,
  });
  if (error) {
    const out = explain(error);
    if (out.status >= 500) console.error(`[api] ${op} ${target ?? ""}: ${error.code ?? ""} ${error.message}`);
    return { ok: false, ...out };
  }
  return { ok: true, data };
}
