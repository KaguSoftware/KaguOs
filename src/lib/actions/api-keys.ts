"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions/account";
import { getSessionContext, type SessionContext } from "@/lib/data/session";
import { isFinanceMember } from "@/lib/fin/access";
import { createApiKey, revokeApiKey } from "@/lib/fin/api-keys";
import { API_SCOPES, type ApiScope } from "@/lib/fin/types";

export type CreateKeyResult = { ok: true; plain: string; name: string } | { ok: false; message: string };

/** The scopes this person can put on a key. The database checks again on every call. */
async function allowed(ctx: SessionContext): Promise<ApiScope[]> {
  const finance = await isFinanceMember(ctx);
  return API_SCOPES.filter((s) => (s.startsWith("finance:") ? finance : ctx.isAdmin));
}

/** The plain key is in this one return value and is never stored or logged. */
export async function createKey(input: { name: string; scopes: string[] }): Promise<CreateKeyResult> {
  const ctx = await getSessionContext();
  const mine = await allowed(ctx);
  if (mine.length === 0) return { ok: false, message: "Not allowed." };
  const scopes = mine.filter((s) => (input.scopes ?? []).includes(s));
  if (scopes.length === 0) return { ok: false, message: "Pick at least one thing the key may do." };
  const res = await createApiKey(ctx.supabase, ctx.userId, String(input.name ?? ""), scopes);
  if ("error" in res) return { ok: false, message: res.error };
  revalidatePath("/admin/api");
  return { ok: true, plain: res.plain, name: res.record.name };
}

export async function revokeKey(id: string): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if ((await allowed(ctx)).length === 0) return { ok: false, message: "Not allowed." };
  if (!z.string().uuid().safeParse(id).success) return { ok: false, message: "Unknown key." };
  const res = await revokeApiKey(ctx.supabase, id);
  if (!res.ok) return { ok: false, message: res.error };
  revalidatePath("/admin/api");
  return { ok: true, message: "Key revoked. It stops working immediately." };
}
