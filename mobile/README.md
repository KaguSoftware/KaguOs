# KaguOs mobile

The iOS and Android app for KaguOs. It's an Expo app (SDK 58) that shows the live site in a full-screen WebView and adds native features the site can't provide on its own:

- push notifications (Expo push), with tap-to-open and banners held back for the conversation already on screen
- App Lock (Face ID / fingerprint, with passcode fallback) and a privacy cover in the app switcher
- screenshot and recording protection on sensitive pages (project secrets, `/management`, `/portal/finance`)
- universal links / App Links and the `kaguos://` scheme
- home-screen quick actions: Messages, New debug task, Search
- native share sheet, file "downloads" (CSV exports) via the share sheet, and haptics
- native offline and error screens that retry automatically
- the microphone for the assistant's live talk (from 1.1.0; the site checks the version in the user agent)
- a native feel (from 1.2.0): see "What changed in 1.2.0"

Sign-in is the website's own (Supabase cookies). The WebView shares the system cookie store, so the session persists.

## How it talks to the site

The contract lives in `../src/lib/native-bridge.ts` (web) and is **copied** into `src/bridge.ts` (app). **Change both together.**

- **Web → app:** `window.ReactNativeWebView.postMessage(JSON.stringify(msg))`, using the `WebToNative` types: `signedIn`, `signedOut`, `download`, `share`, `haptic`, `badge`, `getSettings`, `setAppLock`, `requestPush`.
- **App → web:** a `kagu-native` `CustomEvent` on `window`, using the `NativeToWeb` types: `pushToken` and `settings`.
- **Detection:** the user agent ends with `KaguOsApp/<version> (<ios|android>)`, so the server can tell it's in the app before any JS runs.
- The app only accepts messages from pages on the site's own host. It also injects a small `history` patch so it always knows the current path, which it uses for push suppression and screen-capture rules.

Links: same-host URLs stay in the WebView. Other `http(s)` links open in the in-app browser. `mailto:`, `tel:` and `sms:` links go to the OS.

## What changed in 1.2.0

**A new native build is required** (`eas build`); these are WebView props, so an over-the-air update won't carry them. The site changes work in any build.

- `pullToRefreshEnabled={false}`: the native pull-to-refresh reloaded the whole WebView (blank flash, full re-boot). The site now has its own (below).
- `bounces={false}` (iOS) and `overScrollMode="never"` (Android): no rubber-band or edge glow; the site already sets `overscroll-behavior-y: none`.
- `hideKeyboardAccessoryView`: removes the keyboard's previous/next/Done bar (iOS).
- `keyboardDisplayRequiresUserAction={false}`: a script `focus()` now raises the keyboard (iOS).
- Version `1.2.0` in `app.config.ts`. Build numbers are remote (`appVersionSource: remote`, production auto-increments), so nothing else to bump. The bridge is unchanged.

### Web pull-to-refresh

`../src/components/shell/pull-to-refresh.tsx`, mounted in the `(app)` and `(client)` layouts. It only runs inside this app or an installed PWA (standalone display mode); in a normal browser tab it attaches nothing. At the very top of the page, dragging down past the threshold (with a light haptic) and releasing calls `router.refresh()`: server data reloads in place, no page reload. It stays out of the way inside sheets and dialogs, inner scrollers that aren't at their top, horizontal strips, the Messages routes, while the keyboard is open, and during text selection.

## Files

```
App.tsx              WebView + all wiring (boot, lock, links, bridge, offline)
app.config.ts        Expo config (bundle IDs, links, permissions, plugins)
eas.json             EAS Build / Submit profiles
src/bridge.ts        bridge types (copy of ../src/lib/native-bridge.ts)
src/config.ts        web URL, URL helpers, screen-capture regex
src/push.ts          notification handler, channel, tokens, permission
src/lock.ts          App Lock storage + biometric prompt
src/links.ts         navigation policy (WebView / in-app browser / OS)
src/device-actions.ts  download→share, share sheet, haptics
src/injected.ts      JS injected into the page
src/screens.tsx      lock, privacy cover, offline/error screens
scripts/make-icons.cjs  regenerates assets/ from ../brand/kagu-logo-source.png
```

## Environment

| Variable | Where | What |
| --- | --- | --- |
| `EXPO_PUBLIC_WEB_URL` | `eas.json` profiles, or `.env` locally | The site URL. Also sets the universal-link / App Link host. Placeholder: `https://kagu-os.vercel.app`. |
| `EAS_PROJECT_ID` | env, or paste into `app.config.ts` | Needed for builds and push tokens. `eas init` prints it. |

Android push also needs `google-services.json` (from Firebase) in this folder, plus the FCM V1 key uploaded with `eas credentials`. The config only references the file once it exists.

## Running a dev build

The app uses native modules, so it doesn't run in Expo Go. Use a development build:

```sh
cd mobile
npm install
npx eas-cli@latest login
npx eas-cli@latest init                                   # once; paste the project ID into app.config.ts
npx eas-cli@latest build --profile development --platform android   # or ios
# install the build on a device, then:
npx expo start --dev-client
```

With an Android SDK or emulator you can also build locally with `npx expo run:android`. iOS builds need a Mac, or EAS.

To regenerate the icons: `node scripts/make-icons.cjs`. It uses `sharp` from the web app's `node_modules`.

Checks: `npx tsc --noEmit`, `npx expo-doctor`, `npx expo config --type public`.
