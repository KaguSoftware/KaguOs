/**
 * Push notifications (expo-notifications).
 *
 * The server sends Expo push messages with `data: { url, threadId? }`
 * (see ../../src/lib/push.ts). `url` is a site path to open on tap; `threadId`
 * is the conversation path (e.g. "/messages/<id>"), used to hold back banners
 * for the conversation that's already on screen.
 */
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Linking, Platform } from "react-native";

import { EAS_PROJECT_ID, pathnameOf } from "./config";

export type PushPermission = "granted" | "denied" | "undetermined";

/** The pathname currently shown in the WebView, kept up to date by App.tsx. */
let currentPath = "/";
export function setCurrentPath(path: string) {
  currentPath = path;
}

/**
 * Call once at startup: the foreground presentation rule and the Android channel.
 * A notification for the conversation already open is suppressed (the page
 * shows the message live); everything else shows a banner.
 */
export function configureNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const threadId = notification.request.content.data?.threadId;
      const onScreen = typeof threadId === "string" && pathnameOf(threadId) === currentPath;
      return {
        shouldShowBanner: !onScreen,
        shouldShowList: !onScreen,
        shouldPlaySound: !onScreen,
        shouldSetBadge: true,
      };
    },
  });

  if (Platform.OS === "android") {
    // Must exist before the token is requested, or Android 13+ won't prompt.
    void Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: "#73edb1",
    });
  }
}

export async function getPushPermission(): Promise<PushPermission> {
  const { status } = await Notifications.getPermissionsAsync();
  return status as PushPermission;
}

/** Expo push token, or null on simulators/emulators or without a project ID. */
export async function getPushToken(): Promise<string | null> {
  if (!Device.isDevice) return null; // simulators can't receive remote pushes
  if (!EAS_PROJECT_ID) {
    console.warn("[push] No EAS projectId (run `eas init`); can't get an Expo push token.");
    return null;
  }
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
    return data;
  } catch (e) {
    console.warn("[push] getExpoPushTokenAsync failed", e);
    return null;
  }
}

// "Have we already shown the OS prompt for this user?" — per user, so a new
// account on a shared device gets its own first ask. SecureStore keys allow
// only [A-Za-z0-9._-], so the user id is sanitised.
const askedKey = (userId: string) => `push-asked.${userId.replace(/[^A-Za-z0-9._-]/g, "_")}`;
const LAST_USER_KEY = "push-last-user";

/**
 * After sign-in: ask for permission once per user (if the OS still allows
 * asking) and return the token when permission is granted.
 */
export async function registerForUser(userId: string): Promise<string | null> {
  await SecureStore.setItemAsync(LAST_USER_KEY, userId);
  let { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status !== "granted" && canAskAgain && !(await SecureStore.getItemAsync(askedKey(userId)))) {
    await SecureStore.setItemAsync(askedKey(userId), "1");
    ({ status } = await Notifications.requestPermissionsAsync());
  }
  return status === "granted" ? getPushToken() : null;
}

/** After sign-out: clear the badge and forget the per-user "asked" state. */
export async function forgetUser(): Promise<void> {
  await Notifications.setBadgeCountAsync(0).catch(() => {});
  const last = await SecureStore.getItemAsync(LAST_USER_KEY);
  if (last) await SecureStore.deleteItemAsync(askedKey(last));
  await SecureStore.deleteItemAsync(LAST_USER_KEY);
}

/**
 * The user tapped "turn on notifications": prompt if the OS allows, otherwise
 * open the app's Settings page (the only way back after a denial).
 * Returns the token when permission ends up granted.
 */
export async function requestPush(): Promise<string | null> {
  const current = await Notifications.getPermissionsAsync();
  if (current.status === "granted") return getPushToken();
  if (current.canAskAgain) {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status === "granted") return getPushToken();
    return null;
  }
  await Linking.openSettings();
  return null;
}

/** The site path a notification should open, if any. */
export function pathFromResponse(response: Notifications.NotificationResponse | null): string | null {
  const url = response?.notification.request.content.data?.url;
  return typeof url === "string" && url.startsWith("/") ? url : null;
}
