"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getUserId } from "@/lib/data/session";

/**
 * Device registration for native push (table: push_tokens, 0088).
 *
 * The token is also remembered in an httpOnly cookie so `forgetThisDevice`
 * (called by signOut) can drop the row: after sign-out there is no session to
 * prove ownership with, and a forgotten token would keep pushing the previous
 * user's messages to a shared phone.
 */
const PUSH_TOKEN_COOKIE = "kagu-push-token";

const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;

export async function registerPushToken(token: string, platform: "ios" | "android") {
  if (!EXPO_TOKEN.test(token) || (platform !== "ios" && platform !== "android")) return;
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return;

  // The device may have belonged to someone else (shared phone, re-login as a
  // different user). RLS only lets us touch our own rows, so re-pointing
  // another user's row needs the service client — scoped to this exact token.
  const service = createServiceClient();
  const { error } = await service.from("push_tokens").upsert(
    { token, user_id: userId, platform, last_seen: new Date().toISOString() },
    { onConflict: "token" },
  );
  // No cookie for a phone that isn't registered.
  if (error) {
    console.error("push: could not register this device:", error.message);
    return;
  }

  (await cookies()).set(PUSH_TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

/** Drop this device's token. Safe to call signed in or out. */
export async function forgetThisDevice() {
  const jar = await cookies();
  const token = jar.get(PUSH_TOKEN_COOKIE)?.value;
  if (!token) return;
  try {
    await createServiceClient().from("push_tokens").delete().eq("token", token);
  } catch {
    /* best-effort */
  }
  jar.delete(PUSH_TOKEN_COOKIE);
}
