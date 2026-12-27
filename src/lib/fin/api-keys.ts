import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { API_SCOPES, type ApiScope, type FinApiKey } from "./types";

/**
 * API keys for the MCP connector (PLAN D8/D10). The plain key is shown ONCE at
 * creation; only its SHA-256 hex is stored. Keys are high-entropy random
 * tokens, so a plain (unsalted) SHA-256 is the right primitive: it makes the
 * hash lookup an indexed equality instead of a scan.
 *
 * Never log a key or a hash.
 */

export const KEY_PREFIX = "kagu_";

export function generateApiKey(): string {
  return `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export type VerifiedKey = { userId: string; scopes: ApiScope[]; keyId: string };

/** Shape check (kfin_ = keys made before 0102) before touching the database: cheap rejection of junk. */
export function looksLikeApiKey(token: string | undefined | null): token is string {
  return typeof token === "string" && /^(?:kagu|kfin)_[A-Za-z0-9_-]{43}$/.test(token);
}

/**
 * Resolve a plain key to its owner and the scopes that still hold today: finance
 * ones while the owner is in fin_members, the rest while they are an admin. null
 * when the key is unknown, revoked, or nothing is left of it.
 * Throws when the lookup itself fails: that says nothing about the key.
 */
export async function verifyApiKey(serviceDb: SupabaseClient, plain: string | undefined | null): Promise<VerifiedKey | null> {
  if (!looksLikeApiKey(plain)) return null;
  const hash = sha256Hex(plain);
  const { data, error } = await serviceDb
    .from("fin_api_keys")
    .select("id,user_id,scopes,key_hash,revoked_at")
    .eq("key_hash", hash)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) throw new Error(`fin_api_keys: ${error.message}`);
  if (!data) return null;
  const row = data as { id: string; user_id: string; scopes: string[]; key_hash: string };
  // Defence in depth: constant-time re-compare of what the database matched.
  const a = Buffer.from(row.key_hash, "utf8");
  const b = Buffer.from(hash, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const [member, admin] = await Promise.all([isMember(serviceDb, row.user_id), isAdmin(serviceDb, row.user_id)]);
  const scopes = row.scopes
    .filter((s): s is ApiScope => (API_SCOPES as string[]).includes(s))
    .filter((s) => (s.startsWith("finance:") ? member : admin));
  return scopes.length > 0 ? { userId: row.user_id, scopes, keyId: row.id } : null;
}

export async function isMember(serviceDb: SupabaseClient, userId: string): Promise<boolean> {
  // Same rule as private.is_fin_member(): a client is never a finance member.
  const [member, profile] = await Promise.all([
    serviceDb.from("fin_members").select("user_id").eq("user_id", userId).maybeSingle(),
    serviceDb.from("profiles").select("kind").eq("id", userId).maybeSingle(),
  ]);
  const error = member.error ?? profile.error;
  if (error) throw new Error(`fin_members: ${error.message}`);
  return member.data !== null && (profile.data as { kind: string } | null)?.kind === "member";
}

async function isAdmin(serviceDb: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await serviceDb.from("profiles").select("is_admin,kind").eq("id", userId).maybeSingle();
  if (error) throw new Error(`profiles: ${error.message}`);
  return data?.kind === "member" && data.is_admin === true;
}

const lastTouched = new Map<string, number>();
const TOUCH_EVERY_MS = 5 * 60_000;

/** Update last_used_at at most once per 5 minutes per key per instance. Fire and forget. */
export async function touchLastUsed(serviceDb: SupabaseClient, keyId: string, now: number = Date.now()): Promise<void> {
  const prev = lastTouched.get(keyId);
  if (prev !== undefined && now - prev < TOUCH_EVERY_MS) return;
  lastTouched.set(keyId, now);
  await serviceDb.from("fin_api_keys").update({ last_used_at: new Date(now).toISOString() }).eq("id", keyId);
}

/** For tests. */
export function _resetTouchThrottle(): void {
  lastTouched.clear();
}

export type CreatedApiKey = { plain: string; record: Omit<FinApiKey, "key_hash"> };

/**
 * Create a key for `userId`. Works with the member's own RLS client (RLS allows
 * insert only for user_id = auth.uid()). The plain key is in the return value
 * and NOWHERE else: show it once.
 */
export async function createApiKey(
  db: SupabaseClient,
  userId: string,
  name: string,
  scopes: ApiScope[]
): Promise<CreatedApiKey | { error: string }> {
  const cleanName = name.trim();
  if (!cleanName) return { error: "Give the key a name." };
  if (scopes.length === 0 || scopes.some((s) => !(API_SCOPES as string[]).includes(s))) return { error: "Pick at least one valid scope." };
  const plain = generateApiKey();
  const { data, error } = await db
    .from("fin_api_keys")
    .insert({
      user_id: userId,
      name: cleanName.slice(0, 80),
      key_prefix: plain.slice(0, 12),
      key_hash: sha256Hex(plain),
      scopes: [...new Set(scopes)],
    })
    .select("id,user_id,name,key_prefix,scopes,created_at,last_used_at,revoked_at")
    .single();
  if (error || !data) return { error: error?.message ?? "Could not create the key." };
  return { plain, record: data as Omit<FinApiKey, "key_hash"> };
}

/** Revoke (never delete). Idempotent. */
export async function revokeApiKey(db: SupabaseClient, keyId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await db
    .from("fin_api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId)
    .is("revoked_at", null);
  return error ? { ok: false, error: error.message } : { ok: true };
}
