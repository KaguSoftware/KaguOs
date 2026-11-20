/**
 * Bridge contract between the KaguOs website and this app.
 *
 * ⚠️ COPY of the types in ../../src/lib/native-bridge.ts (the web app). The two
 * packages don't share a build, so THE TWO MUST CHANGE TOGETHER: any edit to
 * WebToNative / NativeToWeb here needs the same edit there, and vice versa.
 *
 *   web → app: window.ReactNativeWebView.postMessage(JSON.stringify(WebToNative))
 *   app → web: window.dispatchEvent(new CustomEvent("kagu-native", { detail: NativeToWeb }))
 */

export type WebToNative =
  /** Signed in: the app may now ask for push permission and send its token. */
  | { type: "signedIn"; userId: string }
  /** Signed out: the app drops its token and clears the badge. */
  | { type: "signedOut" }
  /** Save a generated file (CSV export). `base64` is the file body. */
  | { type: "download"; filename: string; mime: string; base64: string }
  /** Open the native share sheet. */
  | { type: "share"; url?: string; title?: string; text?: string }
  /** Tactile feedback for a completed action. */
  | { type: "haptic"; style: "light" | "success" | "warning" | "error" }
  /** Unread count for the app-icon badge. */
  | { type: "badge"; count: number }
  /** Ask the app for its current settings (answered with `settings`). */
  | { type: "getSettings" }
  /** Turn the Face ID / fingerprint lock on or off. */
  | { type: "setAppLock"; enabled: boolean }
  /** Ask the OS for notification permission again (or open Settings if denied). */
  | { type: "requestPush" };

export type NativeToWeb =
  /** The device's Expo push token, sent after `signedIn` once permission is granted. */
  | { type: "pushToken"; token: string; platform: "ios" | "android" }
  /** Current app settings, in reply to `getSettings` or after a change. */
  | {
      type: "settings";
      appLock: boolean;
      /** Whether this device can do biometrics at all (and which kind). */
      biometrics: "faceId" | "fingerprint" | "iris" | null;
      push: "granted" | "denied" | "undetermined";
      version: string;
    };

// ── App-side helpers (not part of the shared contract) ──────────────────────

/** JS to inject into the page to deliver `msg` as a `kagu-native` event. */
export function nativeToWebScript(msg: NativeToWeb): string {
  return `window.dispatchEvent(new CustomEvent("kagu-native",{detail:${JSON.stringify(msg)}}));true;`;
}

const WEB_TO_NATIVE_TYPES = new Set<WebToNative["type"]>([
  "signedIn", "signedOut", "download", "share", "haptic", "badge", "getSettings", "setAppLock", "requestPush",
]);

/** Parse a postMessage payload into a WebToNative, or null if it isn't one. */
export function parseWebToNative(raw: string): WebToNative | null {
  try {
    const msg = JSON.parse(raw);
    if (msg && typeof msg === "object" && WEB_TO_NATIVE_TYPES.has(msg.type)) return msg as WebToNative;
  } catch {
    // not JSON: ignore
  }
  return null;
}
