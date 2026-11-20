/**
 * The contract between the KaguOs website and the native app shell in mobile/.
 *
 * The app loads the live site in a WebView. The two talk by message:
 *   web → app: window.ReactNativeWebView.postMessage(JSON.stringify(WebToNative))
 *   app → web: the app runs `window.dispatchEvent(new CustomEvent("kagu-native",
 *              { detail: NativeToWeb }))` via injectJavaScript.
 *
 * ⚠️ mobile/src/bridge.ts carries a COPY of these types (the two packages don't
 * share a build). Change both together.
 *
 * The app also appends `KaguOsApp/<version> (<ios|android>)` to the user agent,
 * so the server can tell it is inside the app before any JS runs.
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

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(message: string): void };
  }
}

/** True inside the iOS/Android app. Client-side only. */
export function isNativeApp(): boolean {
  return typeof window !== "undefined" && Boolean(window.ReactNativeWebView);
}

/** True when a user-agent string comes from the app. Usable on the server. */
export function isNativeUserAgent(ua: string | null | undefined): boolean {
  return Boolean(ua && ua.includes("KaguOsApp/"));
}

/** Post a message to the app. A no-op on the plain website. */
export function toNative(msg: WebToNative): boolean {
  if (!isNativeApp()) return false;
  window.ReactNativeWebView!.postMessage(JSON.stringify(msg));
  return true;
}

/** Listen for messages from the app. Returns an unsubscribe function. */
export function onNative<T extends NativeToWeb["type"]>(
  type: T,
  fn: (msg: Extract<NativeToWeb, { type: T }>) => void,
): () => void {
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<NativeToWeb>).detail;
    if (detail?.type === type) fn(detail as Extract<NativeToWeb, { type: T }>);
  };
  window.addEventListener("kagu-native", handler);
  return () => window.removeEventListener("kagu-native", handler);
}

/** Light haptic tap etc. — silently nothing on the web. */
export function haptic(style: "light" | "success" | "warning" | "error" = "light") {
  toNative({ type: "haptic", style });
}

/** Save a text file — see saveBlob. */
export function saveTextFile(filename: string, mime: string, text: string) {
  saveBlob(new Blob([text], { type: mime }), filename);
}

/**
 * Save a file to the user's device. In the app, hands the bytes to the native
 * side, which writes them and opens the share sheet ("Save to Files" etc.) —
 * blob-URL downloads silently do nothing in a WebView. On the web, the usual
 * anchor-click download. Every export in the app goes through here.
 */
export function saveBlob(blob: Blob, filename: string) {
  if (isNativeApp()) {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      toNative({
        type: "download",
        filename,
        mime: blob.type.split(";")[0] || "application/octet-stream",
        base64,
      });
    };
    reader.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Share a link: native share sheet in the app, Web Share where the browser
 * has it. Returns false when neither exists (caller can fall back to copy).
 */
export async function shareLink(input: { url: string; title?: string; text?: string }): Promise<boolean> {
  if (toNative({ type: "share", ...input })) return true;
  if (typeof navigator !== "undefined" && "share" in navigator) {
    try {
      await navigator.share(input);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function canShare(): boolean {
  return isNativeApp() || (typeof navigator !== "undefined" && "share" in navigator);
}
