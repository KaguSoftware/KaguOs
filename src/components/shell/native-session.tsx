"use client";

import { useEffect } from "react";
import { forgetThisDevice, registerPushToken } from "@/lib/actions/push";
import { onNative, toNative } from "@/lib/native-bridge";

/**
 * Tells the native app (mobile/) who is signed in, receives its push token,
 * and keeps the app-icon badge in step with unread messages. Renders nothing,
 * and does nothing on the plain website — every bridge call is a no-op there.
 *
 * Mounted in the (app) and (client) layouts with the signed-in user's id.
 */
export function NativeSession({ userId, unread = 0 }: { userId: string; unread?: number }) {
  useEffect(() => {
    const off = onNative("pushToken", (m) => {
      void registerPushToken(m.token, m.platform);
    });
    toNative({ type: "signedIn", userId });
    return off;
  }, [userId]);

  useEffect(() => {
    toNative({ type: "badge", count: unread });
  }, [unread]);

  return null;
}

/**
 * Mounted on the signed-out pages (/login): the app clears its badge and
 * forgets the user, and this device's push token is dropped so a shared phone
 * stops receiving the previous user's notifications.
 */
export function NativeSignedOut() {
  useEffect(() => {
    if (toNative({ type: "signedOut" })) void forgetThisDevice();
  }, []);
  return null;
}
