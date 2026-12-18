"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/actions/account";
import { createApiKey, revokeApiKey } from "@/lib/fin/api-keys";
import { API_SCOPES, type ApiScope } from "@/lib/fin/types";
import { guard, refresh } from "./shared";

export type CreateKeyResult =
  | { ok: true; plain: string; name: string; prefix: string }
  | { ok: false; message: string };

/**
 * Create a key for the signed-in member. The plain key is in this one return
 * value and is never stored, logged or revalidated into a page.
 */
export async function createKey(input: { name: string; scopes: string[] }): Promise<CreateKeyResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return { ok: false, message: stop?.message ?? "Not allowed." };
  const name = String(input.name ?? "").trim();
  if (!name) return { ok: false, message: "Give the key a name, e.g. “Claude on my laptop”." };
  const scopes = (input.scopes ?? []).filter((s): s is ApiScope => (API_SCOPES as string[]).includes(s));
  if (scopes.length === 0) return { ok: false, message: "Pick at least one scope." };
  const res = await createApiKey(ctx.supabase, ctx.userId, name, scopes);
  if ("error" in res) return { ok: false, message: res.error };
  refresh();
  return { ok: true, plain: res.plain, name: res.record.name, prefix: res.record.key_prefix };
}

export async function revokeKey(id: string): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  if (!z.string().uuid().safeParse(id).success) return { ok: false, message: "Unknown key." };
  const res = await revokeApiKey(ctx.supabase, id);
  if (!res.ok) return { ok: false, message: res.error };
  refresh();
  return { ok: true, message: "Key revoked. It stops working immediately." };
}
