/**
 * Runtime constants and URL helpers.
 */
import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Minimal URL split. React Native's built-in `URL` is a loose regex shim (it can
 * throw on non-http URLs and mangles some hashes), so we parse explicitly.
 * Returns null for anything that isn't `scheme:…`.
 */
export function parseUrl(
  url: string,
): { protocol: string; host: string; path: string; search: string; hash: string } | null {
  const m = /^([a-z][a-z\d+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(url.trim());
  if (!m) return null;
  return {
    protocol: m[1].toLowerCase() + ":",
    // Drop any user:pass@ and lowercase; the port is kept.
    host: (m[2] ?? "").replace(/^.*@/, "").toLowerCase(),
    path: m[3] || "/",
    search: m[4] ?? "",
    hash: m[5] ?? "",
  };
}

/** The live site, from app.config.ts `extra.webUrl` (EXPO_PUBLIC_WEB_URL). No trailing slash. */
export const WEB_URL: string = String(Constants.expoConfig?.extra?.webUrl ?? "https://kagu-os.vercel.app").replace(
  /\/+$/,
  "",
);
export const WEB_HOST = parseUrl(WEB_URL)?.host ?? "";

export const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";

/** Appended to the WebView user agent so the server can detect the app (see native-bridge.ts). */
export const USER_AGENT_SUFFIX = `KaguOsApp/${APP_VERSION} (${Platform.OS === "ios" ? "ios" : "android"})`;

export const EAS_PROJECT_ID: string | undefined =
  Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

export const COLORS = {
  black: "#000000",
  accent: "#73edb1",
  text: "#ffffff",
  muted: "#8a8a8a",
} as const;

/** How long the app may sit in the background before App Lock asks again. */
export const LOCK_AFTER_MS = 5 * 60 * 1000;

/**
 * Pages where screenshots and screen recording are blocked (and, on Android,
 * the app-switcher snapshot is blanked by FLAG_SECURE):
 *   /work/projects/<id>  the project page, which shows the project's secrets (credentials)
 *   /finance/…           company money and contracts
 *   /management/…        old links into the above
 *   /portal/finance/…    a client's invoices and payments
 * Matched against the pathname only.
 */
export const SCREEN_CAPTURE_BLOCKED = /^\/(?:work\/projects\/(?!new\/?$)[^/]+\/?$|management(?:\/|$)|finance(?:\/|$)|portal\/finance(?:\/|$))/;

/** Pathname of a URL or path string ("/" if it can't be parsed). */
export function pathnameOf(url: string): string {
  if (url.startsWith("/")) return url.split(/[?#]/)[0] || "/";
  return parseUrl(url)?.path ?? "/";
}

/** True for http(s) URLs on the site's own host. */
export function isSameHost(url: string): boolean {
  const u = parseUrl(url);
  return !!u && (u.protocol === "https:" || u.protocol === "http:") && u.host === WEB_HOST;
}

/** Absolute site URL for a path like "/messages" (an absolute on-host URL passes through). */
export function siteUrl(path: string): string {
  if (isSameHost(path)) return path;
  return WEB_URL + (path.startsWith("/") ? path : `/${path}`);
}

/**
 * Map an incoming deep link to a site path, or null if it isn't for us.
 *   https://<host>/messages/123  → /messages/123   (universal link / App Link)
 *   kaguos://messages/123        → /messages/123   (custom scheme)
 *   kaguos:///messages/123       → /messages/123
 * Dev-client launch URLs (exp+kaguos://expo-development-client/…) are ignored.
 */
export function deepLinkToPath(url: string): string | null {
  if (isSameHost(url)) {
    const u = parseUrl(url)!;
    return u.path + u.search + u.hash;
  }
  const m = /^kaguos:\/\/(.*)$/i.exec(url);
  if (!m) return null;
  const rest = m[1].replace(/^\/+/, "");
  if (rest.startsWith("expo-development-client")) return null;
  return `/${rest}`;
}
