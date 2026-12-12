/**
 * KaguOs native shell.
 *
 * A full-screen WebView around the live site, plus native features the site
 * drives through the bridge (src/bridge.ts) and some it can't do itself:
 * push notifications, App Lock, screen-capture protection, deep links, quick
 * actions, native share/download/haptics, and an offline screen.
 *
 * State overview
 *   boot        initial URL + App Lock flag, resolved before the WebView mounts
 *   locked      the native lock screen is up
 *   appState    for the privacy cover and the 5-minute relock timer
 *   loadError   the WebView failed; the native error/offline screen is up
 */
import NetInfo from "@react-native-community/netinfo";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import * as QuickActions from "expo-quick-actions";
import * as ScreenCapture from "expo-screen-capture";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { type ComponentType, type Ref, useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus, BackHandler, Platform, StyleSheet, View } from "react-native";
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewNavigation, type WebViewProps } from "react-native-webview";

import { type NativeToWeb, type WebToNative, nativeToWebScript, parseWebToNative } from "./src/bridge";
import {
  APP_VERSION,
  COLORS,
  LOCK_AFTER_MS,
  SCREEN_CAPTURE_BLOCKED,
  USER_AGENT_SUFFIX,
  deepLinkToPath,
  isSameHost,
  pathnameOf,
  siteUrl,
} from "./src/config";
import { haptic, saveAndShareFile, shareContent } from "./src/device-actions";
import { HISTORY_PATCH, NAV_MESSAGE, OPEN_PALETTE, navigateScript } from "./src/injected";
import { openOutside, shouldLoadInWebView } from "./src/links";
import { authenticate, getAppLock, getBiometrics, storeAppLock } from "./src/lock";
import {
  configureNotifications,
  forgetUser,
  getPushPermission,
  pathFromResponse,
  registerForUser,
  requestPush,
  setCurrentPath,
} from "./src/push";
import { ErrorScreen, LockScreen, PrivacyCover } from "./src/screens";

// ── Module-level setup (runs once, before the first render) ────────────────
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: true, duration: 250 });
configureNotifications();

/** Splash stays up until the first page load ends, or this long at most. */
const SPLASH_TIMEOUT_MS = 4000;
const PLATFORM = Platform.OS === "ios" ? "ios" : "android";
const CAPTURE_KEY = "kagu-sensitive";

// react-native-webview declares `class WebView<P = undefined>` with props
// `WebViewProps & P`; under strict TS, `X & undefined` is `never`, so JSX
// rejects every prop. Re-type it with P = {} (runtime is unchanged).
type WebViewHandle = RNWebView<{}>;
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;

// ── Quick actions (long-press the app icon) ────────────────────────────────
type QuickTarget = { path?: string; script?: string };
const QUICK_ACTIONS: (QuickActions.Action & { target: QuickTarget })[] = [
  { id: "messages", title: "Messages", icon: Platform.OS === "ios" ? "symbol:bubble.left.and.bubble.right" : "ic_launcher", target: { path: "/messages" } },
  { id: "new-debug-task", title: "New debug task", icon: Platform.OS === "ios" ? "symbol:ladybug" : "ic_launcher", target: { path: "/debug/new" } },
  { id: "search", title: "Search", icon: Platform.OS === "ios" ? "search" : "ic_launcher", target: { script: OPEN_PALETTE } },
];
const quickTarget = (action: QuickActions.Action | undefined | null) =>
  QUICK_ACTIONS.find((a) => a.id === action?.id)?.target;

async function buildSettings(): Promise<NativeToWeb> {
  const [appLock, biometrics, push] = await Promise.all([getAppLock(), getBiometrics(), getPushPermission()]);
  return { type: "settings", appLock, biometrics, push, version: APP_VERSION };
}

export default function App() {
  const webRef = useRef<WebViewHandle>(null);

  const [boot, setBoot] = useState<{ uri: string } | null>(null);
  /** Bumped to remount the WebView (retry after an error, crashed web process). */
  const [webKey, setWebKey] = useState(0);
  const [appLock, setAppLock] = useState(false);
  const [locked, setLocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [appState, setAppState] = useState<AppStateStatus>((AppState.currentState as AppStateStatus | null) ?? "active");
  const [loadError, setLoadError] = useState<{ detail?: string } | null>(null);
  const [online, setOnline] = useState(true);

  const appLockRef = useRef(false);
  const lockedRef = useRef(false);
  const autoPromptedRef = useRef(false);
  const backgroundAtRef = useRef<number | null>(null);
  const loadedOnceRef = useRef(false);
  const splashHiddenRef = useRef(false);
  const canGoBackRef = useRef(false);
  const lastUrlRef = useRef<string | null>(null);
  const pathRef = useRef<string | null>(null);
  const captureBlockedRef = useRef(false);
  const afterLoadRef = useRef<string[]>([]);
  const handledResponseRef = useRef<string | null>(null);

  // ── Small helpers ────────────────────────────────────────────────────────
  const hideSplash = useCallback(() => {
    if (splashHiddenRef.current) return;
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  const send = useCallback((msg: NativeToWeb) => {
    webRef.current?.injectJavaScript(nativeToWebScript(msg));
  }, []);

  const lock = useCallback(() => {
    autoPromptedRef.current = false;
    lockedRef.current = true;
    setLocked(true);
  }, []);

  /** Remount the WebView at `url` (fresh load; used for retry and process crashes). */
  const reloadAt = useCallback((url: string) => {
    setLoadError(null);
    setBoot({ uri: url });
    setWebKey((k) => k + 1);
  }, []);

  /** Go to a site path (deep link, notification, quick action). */
  const navigate = useCallback(
    (path: string, script?: string) => {
      const url = siteUrl(path);
      if (script) afterLoadRef.current.push(script);
      if (!loadedOnceRef.current || loadError) {
        reloadAt(url);
      } else {
        webRef.current?.injectJavaScript(navigateScript(url));
      }
    },
    [loadError, reloadAt],
  );

  const runQuickAction = useCallback(
    (action: QuickActions.Action) => {
      const target = quickTarget(action);
      if (!target) return;
      if (target.path) navigate(target.path, target.script);
      else if (target.script && loadedOnceRef.current && !loadError) webRef.current?.injectJavaScript(target.script);
      else if (target.script) afterLoadRef.current.push(target.script);
    },
    [navigate, loadError],
  );

  /** Track the page the user is on: Android back, push suppression, screen-capture policy. */
  const trackUrl = useCallback((url: string) => {
    if (!isSameHost(url)) return;
    lastUrlRef.current = url;
    const path = pathnameOf(url);
    if (path === pathRef.current) return;
    pathRef.current = path;
    setCurrentPath(path);

    const blocked = SCREEN_CAPTURE_BLOCKED.test(path);
    if (blocked !== captureBlockedRef.current) {
      captureBlockedRef.current = blocked;
      (blocked ? ScreenCapture.preventScreenCaptureAsync(CAPTURE_KEY) : ScreenCapture.allowScreenCaptureAsync(CAPTURE_KEY)).catch(
        () => {},
      );
    }
  }, []);

  // ── Boot: work out the first URL and the lock state, then mount the WebView ──
  useEffect(() => {
    (async () => {
      let path = "/";
      try {
        const [initialUrl, lockOn] = await Promise.all([Linking.getInitialURL(), getAppLock()]);
        appLockRef.current = lockOn;
        setAppLock(lockOn);
        if (lockOn) lock(); // cold start with App Lock on

        // Priority: tapped notification > deep link > quick action > home.
        const response = Notifications.getLastNotificationResponse();
        if (response) handledResponseRef.current = response.notification.request.identifier;
        const fromNotification = pathFromResponse(response);
        const fromLink = initialUrl ? deepLinkToPath(initialUrl) : null;
        const fromQuick = quickTarget(QuickActions.initial);
        if (fromNotification) path = fromNotification;
        else if (fromLink) path = fromLink;
        else if (fromQuick) {
          path = fromQuick.path ?? "/";
          if (fromQuick.script) afterLoadRef.current.push(fromQuick.script);
        }
      } catch (e) {
        console.warn("[boot]", e);
      }
      setBoot({ uri: siteUrl(path) });
    })();

    const splashTimer = setTimeout(hideSplash, SPLASH_TIMEOUT_MS);
    return () => clearTimeout(splashTimer);
  }, [hideSplash, lock]);

  // ── Deep links, notification taps, quick actions while running ────────────
  useEffect(() => {
    const linkSub = Linking.addEventListener("url", ({ url }) => {
      const path = deepLinkToPath(url);
      if (path) navigate(path);
    });
    const tapSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const id = response.notification.request.identifier;
      if (id === handledResponseRef.current) return; // already used at cold start
      handledResponseRef.current = id;
      const path = pathFromResponse(response);
      if (path) navigate(path);
    });
    const quickSub = QuickActions.addListener(runQuickAction);
    return () => {
      linkSub.remove();
      tapSub.remove();
      quickSub.remove();
    };
  }, [navigate, runQuickAction]);

  useEffect(() => {
    QuickActions.setItems(QUICK_ACTIONS.map(({ target: _target, ...action }) => action)).catch(() => {});
  }, []);

  // ── App Lock: relock after 5 min in background; privacy cover via appState ──
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppState(next);
      if (next === "background") {
        backgroundAtRef.current = Date.now();
      } else if (next === "active") {
        const since = backgroundAtRef.current;
        backgroundAtRef.current = null;
        if (appLockRef.current && !lockedRef.current && since !== null && Date.now() - since > LOCK_AFTER_MS) lock();
      }
    });
    return () => sub.remove();
  }, [lock]);

  const unlock = useCallback(async () => {
    setUnlocking(true);
    const ok = await authenticate();
    setUnlocking(false);
    if (ok) {
      lockedRef.current = false;
      setLocked(false);
    }
  }, []);

  // Prompt automatically once per lock, when the app is in front. (The Face ID
  // sheet itself flips iOS to "inactive" and back, so this must not re-fire
  // after a cancel; the Unlock button is there for that.)
  useEffect(() => {
    if (locked && appState === "active" && !autoPromptedRef.current) {
      autoPromptedRef.current = true;
      void unlock();
    }
  }, [locked, appState, unlock]);

  // ── Offline: reload automatically when the connection comes back ──────────
  useEffect(
    () =>
      NetInfo.addEventListener((s) => {
        setOnline(s.isConnected !== false && s.isInternetReachable !== false);
      }),
    [],
  );
  useEffect(() => {
    if (online && loadError) reloadAt(lastUrlRef.current ?? boot?.uri ?? siteUrl("/"));
    // Only on reconnect, not on every error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  // ── Android hardware back: WebView history first ──────────────────────────
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (lockedRef.current || !canGoBackRef.current) return false; // default: leave the app
      webRef.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  // ── Bridge ───────────────────────────────────────────────────────────────
  const handleBridge = useCallback(
    async (msg: WebToNative) => {
      switch (msg.type) {
        case "signedIn": {
          const token = await registerForUser(msg.userId);
          if (token) send({ type: "pushToken", token, platform: PLATFORM });
          break;
        }
        case "signedOut":
          await forgetUser();
          break;
        case "download":
          await saveAndShareFile(msg.filename, msg.mime, msg.base64);
          break;
        case "share":
          await shareContent(msg);
          break;
        case "haptic":
          await haptic(msg.style);
          break;
        case "badge":
          await Notifications.setBadgeCountAsync(Math.max(0, Math.floor(Number(msg.count)) || 0));
          break;
        case "getSettings":
          send(await buildSettings());
          break;
        case "setAppLock": {
          // Turning it on needs one successful prompt, so nobody enables a lock
          // they can't open. Turning it off happens from inside the unlocked app.
          const enable = msg.enabled && (await authenticate("Turn on App Lock"));
          if (enable || !msg.enabled) {
            await storeAppLock(enable);
            appLockRef.current = enable;
            setAppLock(enable);
          }
          send(await buildSettings());
          break;
        }
        case "requestPush": {
          const token = await requestPush();
          if (token) send({ type: "pushToken", token, platform: PLATFORM });
          send(await buildSettings());
          break;
        }
      }
    },
    [send],
  );

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      // Only the site itself may talk to the app.
      if (!isSameHost(e.nativeEvent.url)) return;
      const { data } = e.nativeEvent;
      if (data.includes(NAV_MESSAGE)) {
        try {
          const nav = JSON.parse(data);
          if (nav?.type === NAV_MESSAGE && typeof nav.url === "string") trackUrl(nav.url);
        } catch {}
        return;
      }
      const msg = parseWebToNative(data);
      if (msg) handleBridge(msg).catch((err) => console.warn(`[bridge] ${msg.type} failed`, err));
    },
    [handleBridge, trackUrl],
  );

  // ── WebView events ───────────────────────────────────────────────────────
  const onNavigationStateChange = useCallback(
    (nav: WebViewNavigation) => {
      canGoBackRef.current = nav.canGoBack;
      trackUrl(nav.url);
    },
    [trackUrl],
  );

  const onLoad = useCallback(() => {
    // Successful load: run anything queued for "after the page is ready".
    const scripts = afterLoadRef.current.splice(0);
    for (const s of scripts) webRef.current?.injectJavaScript(s);
  }, []);

  const onLoadEnd = useCallback(() => {
    loadedOnceRef.current = true;
    hideSplash();
  }, [hideSplash]);

  const retry = useCallback(() => {
    reloadAt(lastUrlRef.current ?? boot?.uri ?? siteUrl("/"));
  }, [boot, reloadAt]);

  return (
    <View style={styles.root}>
      {/* Light content over the page; the app is edge-to-edge (SDK 58 default), and the
          site draws under the status bar using env(safe-area-inset-*). */}
      <StatusBar style="light" />

      {boot && (
        <WebView
          key={webKey}
          ref={webRef}
          source={{ uri: boot.uri }}
          style={styles.web}
          containerStyle={styles.web}
          // Identity: lets the server tell it's the app (see native-bridge.ts).
          applicationNameForUserAgent={USER_AGENT_SUFFIX}
          // Session: Supabase auth lives in cookies; keep them in the shared store.
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          // Full screen: the page handles safe areas itself (viewport-fit=cover).
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          // Feel.
          allowsBackForwardNavigationGestures
          // No native pull-to-refresh (iOS): it reloads the whole WebView (blank
          // flash, full re-boot). The site draws its own, which soft-refreshes
          // server data with router.refresh() (components/shell/pull-to-refresh.tsx).
          pullToRefreshEnabled={false}
          // No rubber-band either (iOS; the site sets overscroll-behavior-y: none
          // on <body>, and the web pull-to-refresh needs the page to stay put).
          bounces={false}
          // Android's edge glow, same reason.
          overScrollMode="never"
          // Drop the keyboard's ‹ › Done accessory bar (iOS).
          hideKeyboardAccessoryView
          // So focus() from script (opening a composer, the palette) raises the keyboard (iOS).
          keyboardDisplayRequiresUserAction={false}
          allowsInlineMediaPlayback
          // The assistant's voice may start without a tap: live talk opened by a
          // Siri shortcut (/assistant?talk=1) is hands-free. Only our own site loads here.
          mediaPlaybackRequiresUserAction={false}
          // No peek preview on long-press (iOS). The raw-URL sheet can still appear
          // for plain links; the site's -webkit-touch-callout: none handles that.
          allowsLinkPreview={false}
          decelerationRate="normal"
          // Links: everything goes through our policy (originWhitelist "*" so
          // mailto:/tel: reach it instead of RN-WebView's own handling).
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={shouldLoadInWebView}
          setSupportMultipleWindows={false}
          onOpenWindow={(e) => {
            const url = e.nativeEvent.targetUrl;
            if (isSameHost(url)) webRef.current?.injectJavaScript(navigateScript(url));
            else openOutside(url);
          }}
          // File uploads: <input type=file> uses the native picker on both
          // platforms (camera needs the CAMERA permission / NSCameraUsageDescription).
          // getUserMedia from our own pages is granted without a second prompt.
          mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
          // Bridge.
          injectedJavaScriptBeforeContentLoaded={HISTORY_PATCH}
          onMessage={onMessage}
          onNavigationStateChange={onNavigationStateChange}
          onLoadStart={(e) => trackUrl(e.nativeEvent.url)}
          onLoad={onLoad}
          onLoadEnd={onLoadEnd}
          // Failures → native error/offline screen.
          onError={(e) => setLoadError({ detail: e.nativeEvent.description })}
          onHttpError={(e) => {
            // 4xx pages are rendered by the site itself; 5xx means it's down.
            if (e.nativeEvent.statusCode >= 500 && isSameHost(e.nativeEvent.url)) {
              setLoadError({ detail: `The server returned an error (${e.nativeEvent.statusCode}).` });
            }
          }}
          renderError={() => <View style={styles.root} />}
          // The web content process can be killed under memory pressure: reload.
          onContentProcessDidTerminate={() => webRef.current?.reload()}
          onRenderProcessGone={() => reloadAt(lastUrlRef.current ?? boot.uri)}
          webviewDebuggingEnabled={__DEV__}
        />
      )}

      {loadError && <ErrorScreen offline={!online} detail={loadError.detail} onRetry={retry} />}
      {locked && <LockScreen onUnlock={unlock} busy={unlocking} />}
      {!locked && appLock && appState !== "active" && <PrivacyCover />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.black },
  web: { flex: 1, backgroundColor: COLORS.black },
});
