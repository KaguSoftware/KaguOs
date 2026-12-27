import "server-only";
import { isReviewAccount } from "@/lib/data/session";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Native push notifications through the Expo Push API, which forwards to
 * APNs (iOS) and FCM (Android). Tokens come from the app in mobile/ via
 * registerPushToken (lib/actions/push.ts) and live in `push_tokens` (0088).
 *
 * Best-effort, like lib/actions/notify.ts: call it from inside `after()` and
 * never let a failure reach the user's action. Users without the app simply
 * have no tokens, so this is a no-op for them.
 *
 * Reads other users' tokens, which RLS forbids, so it uses the service-role
 * client. Callers have already decided WHO to notify; this only delivers, except
 * to a phone that is showing the demo: a real title must not appear over it.
 */

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
/** Expo accepts at most 100 messages per request. */
const BATCH = 100;

export type PushPayload = {
  title: string;
  body?: string;
  /** Path inside KaguOs the app opens on tap, e.g. "/messages/<id>". */
  url?: string;
  /**
   * Groups notifications per conversation (iOS threadId / Android tag), so a
   * busy thread collapses instead of filling the lock screen.
   */
  threadId?: string;
};

/** Expo is a third party; a stalled connection must not hold the invocation. */
const TIMEOUT_MS = 10_000;

type TokenRow = {
  token: string;
  profiles: { email: string; showcase_mode: boolean | null } | null;
};

type ExpoTicket = { status: "ok" | "error"; details?: { error?: string } };

export async function sendPush(userIds: string[], payload: PushPayload): Promise<void> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return;

  try {
    const service = createServiceClient();
    const { data, error } = await service
      .from("push_tokens")
      .select("token, profiles(email, showcase_mode)")
      .in("user_id", ids);
    if (error) {
      console.error("sendPush: read tokens", error.code);
      return;
    }
    const tokens = ((data ?? []) as unknown as TokenRow[])
      .filter((r) => r.profiles && !r.profiles.showcase_mode && !isReviewAccount(r.profiles.email))
      .map((r) => r.token);
    if (tokens.length === 0) return;

    const messages = tokens.map((to) => ({
      to,
      title: payload.title,
      body: payload.body,
      sound: "default",
      data: { url: payload.url ?? "/", threadId: payload.threadId },
      // iOS groups notifications by threadId. Android doesn't group remote
      // pushes per conversation (no tag via Expo); they share one channel.
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
      channelId: "default",
    }));

    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    // Optional: required only if "enhanced push security" is on in Expo.
    if (process.env.EXPO_ACCESS_TOKEN) {
      headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
    }

    const dead: string[] = [];
    for (let i = 0; i < messages.length; i += BATCH) {
      const chunk = messages.slice(i, i + BATCH);
      try {
        const res = await fetch(EXPO_PUSH_URL, {
          method: "POST",
          headers,
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) {
          console.error("sendPush: Expo answered", res.status);
          continue;
        }
        const json = (await res.json()) as { data?: ExpoTicket[] };
        json.data?.forEach((ticket, j) => {
          if (ticket.status === "error" && ticket.details?.error === "DeviceNotRegistered") {
            dead.push(chunk[j].to);
          }
        });
      } catch (e) {
        console.error("sendPush: batch failed", e instanceof Error ? e.name : "unknown");
      }
    }

    // App uninstalled or token rotated — stop sending to it.
    if (dead.length > 0) {
      await service.from("push_tokens").delete().in("token", dead);
    }
  } catch (e) {
    // Best-effort: never fail the caller. The name only, never tokens.
    console.error("sendPush", e instanceof Error ? e.name : "unknown");
  }
}
