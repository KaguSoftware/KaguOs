/**
 * Where a URL opens: in the WebView, the in-app browser, or another app.
 */
import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";
import type { ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";

import { COLORS, isSameHost, parseUrl } from "./config";

/**
 * onShouldStartLoadWithRequest policy:
 *   - same-host http(s)               → load in the WebView
 *   - sub-frames (iframes/embeds)     → load normally (iOS reports isTopFrame)
 *   - about:/data:/blob:              → load normally (page internals)
 *   - other http(s)                   → in-app browser (SFSafariViewController / Custom Tabs)
 *   - mailto:/tel:/sms:/anything else → the OS (Mail, Phone, Messages, …)
 */
export function shouldLoadInWebView(req: ShouldStartLoadRequest): boolean {
  const { url } = req;
  if (req.isTopFrame === false) return true;
  if (/^(about|data|blob):/i.test(url)) return true;
  if (isSameHost(url)) return true;
  openOutside(url);
  return false;
}

/** Open a non-site URL outside the WebView. */
export function openOutside(url: string): void {
  const protocol = parseUrl(url)?.protocol;
  if (protocol === "https:" || protocol === "http:") {
    WebBrowser.openBrowserAsync(url, {
      controlsColor: COLORS.accent,
      toolbarColor: COLORS.black,
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    }).catch(() => {});
  } else if (protocol) {
    // mailto:, tel:, sms:, maps, etc. Fails silently if nothing handles it.
    Linking.openURL(url).catch(() => {});
  }
}
