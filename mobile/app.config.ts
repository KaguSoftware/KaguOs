/**
 * Expo app config for the KaguOs native shell.
 *
 * The app is a WebView around the live site plus native features (push,
 * biometric lock, share/download, deep links). See README.md.
 */
/// <reference types="node" />
import { existsSync } from "fs";
import { resolve } from "path";
import type { ExpoConfig } from "expo/config";

// ─────────────────────────────────────────────────────────────────────────────
// The production URL of the KaguOs site (also set per profile in eas.json).
// Universal links, App Links, and the "same host stays in the WebView" rule
// all derive from this host — change it here and in eas.json together.
// ─────────────────────────────────────────────────────────────────────────────
const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || "https://kagu-os.vercel.app").replace(/\/+$/, "");
const WEB_HOST = new URL(WEB_URL).host;

const BLACK = "#000000";
const ACCENT = "#73edb1";

// Firebase config for Android push (FCM). Added by the user later; only wire
// it in when present so `expo config` / prebuild don't crash without it.
const GOOGLE_SERVICES = "./google-services.json";
const hasGoogleServices = existsSync(resolve(__dirname, GOOGLE_SERVICES));

// EAS project ID (needed for builds and Expo push tokens). `eas init` can't
// edit a dynamic config, so it prints the ID: paste it here (or set EAS_PROJECT_ID).
// @parsa-mansouri/kaguos — https://expo.dev/accounts/parsa-mansouri/projects/kaguos
const EAS_PROJECT_ID =
  process.env.EAS_PROJECT_ID || "d6c22d2a-13ff-4792-b633-7acc22d84a4e";
/** The Expo account that owns the EAS project (must match the project ID). */
const EAS_OWNER = "parsa-mansouri";

const FACE_ID_REASON = "KaguOs uses Face ID to unlock the app when App Lock is on.";

const config: ExpoConfig = {
  name: "KaguOs",
  slug: "kaguos",
  owner: EAS_OWNER,
  scheme: "kaguos",
  // 1.1.0 adds the microphone (live talk). The site checks this version in the
  // user agent (src/lib/assistant/live-talk.ts, LIVE_TALK_MIN_APP_VERSION).
  // 1.2.0 is the native-feel shell: no native pull-to-refresh or bounce, no
  // keyboard accessory bar, programmatic focus raises the keyboard. Build
  // numbers are remote (eas.json appVersionSource), so only this changes.
  version: "1.2.0",
  orientation: "default",
  userInterfaceStyle: "dark",
  backgroundColor: BLACK,
  icon: "./assets/icon.png",
  platforms: ["ios", "android"],

  ios: {
    bundleIdentifier: "com.kagusoftware.kaguos",
    supportsTablet: true,
    associatedDomains: [`applinks:${WEB_HOST}`],
    infoPlist: {
      // <input type="file" accept="image/*"> offers "Take Photo" and "Photo Library".
      NSCameraUsageDescription: "KaguOs uses the camera to attach photos to tasks and messages.",
      NSPhotoLibraryUsageDescription: "KaguOs lets you attach images from your library to tasks and messages.",
      NSFaceIDUsageDescription: FACE_ID_REASON,
      // Live talk with the assistant (Majed only) uses getUserMedia from our own pages;
      // the WebView grants same-host requests (mediaCapturePermissionGrantType in App.tsx).
      NSMicrophoneUsageDescription: "KaguOs uses the microphone for live talk with the assistant.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },

  android: {
    package: "com.kagusoftware.kaguos",
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: BLACK,
    },
    softwareKeyboardLayoutMode: "resize",
    // Android hardware back is handled in App.tsx (WebView history first).
    predictiveBackGestureEnabled: false,
    permissions: [
      "android.permission.CAMERA",
      // Live talk: WebRTC audio from our own pages in the WebView.
      "android.permission.RECORD_AUDIO",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.USE_BIOMETRIC",
    ],
    // App Links: https://<host>/* opens in the app. Verified via
    // https://<host>/.well-known/assetlinks.json (served by the web app).
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [{ scheme: "https", host: WEB_HOST, pathPrefix: "/" }],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
    ...(hasGoogleServices ? { googleServicesFile: GOOGLE_SERVICES } : {}),
  },

  plugins: [
    [
      "expo-notifications",
      {
        icon: "./assets/notification-icon.png",
        color: ACCENT,
      },
    ],
    ["expo-local-authentication", { faceIDPermission: FACE_ID_REASON }],
    ["expo-secure-store", { faceIDPermission: FACE_ID_REASON }],
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        backgroundColor: BLACK,
        imageWidth: 180,
        resizeMode: "contain",
      },
    ],
    "expo-web-browser",
    "expo-sharing",
    // Quick actions are set at runtime with QuickActions.setItems (App.tsx), so
    // the plugin needs no static config. Listed so autolinking/prebuild see it.
    "expo-quick-actions",
    // expo-screen-capture has no config plugin; nothing to add.
  ],

  extra: {
    webUrl: WEB_URL,
    eas: EAS_PROJECT_ID ? { projectId: EAS_PROJECT_ID } : {},
  },
};

export default config;
