# Shipping KaguOs to the App Store and Google Play

The native app lives in `mobile/` (Expo). It loads the live site in a WebView and adds push notifications, Face ID / fingerprint lock, camera upload, the share sheet, file saving, home-screen quick actions and deep links. The website side (legal pages, account deletion, report/block, push sending) is in `src/`.

Bundle ID / package for both stores: **`com.kagusoftware.kaguos`**.

---

## 0. One-time accounts and keys

| What | Where | Notes |
|---|---|---|
| Apple Developer Program (organisation) | developer.apple.com | $99/yr. Note your **Team ID** (Membership page). |
| App record | App Store Connect → Apps → + | Name "KaguOs", bundle ID above, SKU `kaguos`. Note the **Apple ID** (App Information) → this is `ascAppId`. |
| Google Play Console (organisation) | play.google.com/console | $25 once. An organisation account avoids the 12-tester / 14-day closed test required of new personal accounts. |
| App record | Play Console → Create app | Name "KaguOs", app, free. |
| Play service account (for `eas submit`) | Play Console → Setup → API access | Create a service account with **Release manager** access, download JSON → save as `mobile/play-service-account.json` (git-ignored). |
| Firebase project (Android push) | console.firebase.google.com | Add an Android app with package `com.kagusoftware.kaguos`, download **`google-services.json`** → `mobile/google-services.json`. Then Project settings → Service accounts → Generate new private key (the FCM v1 key, uploaded to EAS below). |
| Expo account | expo.dev | Free plan is enough. |

## 1. Website prerequisites (Vercel)

1. Database migrations `0088`–`0090` (push tokens, report/block, deletion fix) are already applied to the linked Supabase.
2. In Vercel → Project → Settings → Environment Variables, add:
   - `REVIEW_ACCOUNT_EMAILS` = `appreview@kagusoftware.com`
   - `EXPO_ACCESS_TOKEN` *(optional; only if you turn on "Enhanced push security" in Expo)*
3. Deploy (push to `main`).
4. Create the reviewer account (prints the password; keep it for the review notes):
   ```bash
   npm run review:account
   ```

## 2. Terminal: first-time EAS setup

```bash
npm install -g eas-cli
cd mobile
eas login
eas init                      # creates the EAS project and prints its ID
```

`eas init` can't edit `app.config.ts` (it's code, not JSON), so copy the project ID it prints into the `EAS_PROJECT_ID` constant near the top of `mobile/app.config.ts`. **Push notifications don't work without it.**

Set the live site URL. Edit `mobile/eas.json` and replace every `EXPO_PUBLIC_WEB_URL` value with your production URL (e.g. `https://kagu-os.vercel.app`), or set it once on EAS:

```bash
eas env:create --name EXPO_PUBLIC_WEB_URL --value https://YOUR-DOMAIN --environment production --environment preview --environment development --visibility plaintext
```

Credentials. Let EAS create and manage everything when it asks:

```bash
eas credentials --platform ios        # distribution cert + provisioning profile + push key (APNs)
eas credentials --platform android    # keystore; then "Google Service Account" → "Push Notifications (FCM V1)" → upload the Firebase private key JSON
```

## 3. Terminal: test builds on your own phones

```bash
eas build --profile development --platform ios        # registers your iPhone (follow the device-registration link it prints)
eas build --profile development --platform android    # installable .apk
npx expo start --dev-client                           # run JS against the dev builds
```

Or a test build without the dev tooling:

```bash
eas build --profile preview --platform all
```

What to check on a phone:
- sign in
- allow notifications
- send yourself a DM from another account → push arrives, and tapping it opens the thread
- Account → App lock on → background the app for 5+ min → Face ID prompt
- attach a photo with the camera
- export a CSV → share sheet
- long-press the app icon → quick actions

## 4. Deep-link files (fill in once you have the IDs)

Edit these two files in the web repo and deploy:
- `public/.well-known/apple-app-site-association`: replace `REPLACE_TEAM_ID` with your Apple Team ID (2 places).
- `public/.well-known/assetlinks.json`: replace the fingerprint with the **SHA-256 of Play's app signing key** (Play Console → Test and release → App integrity → App signing). Also add the upload-key SHA-256 that this prints:
  ```bash
  eas credentials --platform android
  ```

## 5. Terminal: production builds and submission

```bash
cd mobile
eas build --profile production --platform all
```

**iOS:** set `ascAppId` in `mobile/eas.json`, then:

```bash
eas submit --platform ios --latest
```

**Android:** Google requires the very first release to be uploaded by hand.
1. Download the `.aab` from the EAS build page.
2. Play Console → Test and release → Testing → **Internal testing** → Create release → upload it.

After that, every release can go from the terminal:

```bash
eas submit --platform android --latest
```

Next releases. Web-only changes need **no** app update; the app loads the live site. Rebuild only when `mobile/` changes:

```bash
eas build --profile production --platform all --auto-submit
```

## 6. Apple: request unlisted distribution

After the build is approved, or alongside the first submission:
1. Apply at **developer.apple.com/contact/request/unlisted-app**.
2. Give the App Store Connect app ID and explain: "KaguOs is a private workspace for Kagu Software's team and clients; accounts are created by us and there is no public sign-up."

Once approved, the app installs from a direct App Store link only.

## 7. App Review notes (App Store Connect → App Review Information)

> KaguOs is the private studio workspace of Kagu Software (Istanbul). Accounts are created by the company for its staff and clients; there is no public sign-up.
>
> Demo account: appreview@kagusoftware.com / <password printed by `npm run review:account`>. It is locked to demonstration data and cannot see real customer data.
>
> Native features: push notifications for messages and assignments; optional Face ID lock (Account → App lock); camera/photo attachments in Messages and Debug; native share sheet for project links; CSV exports saved through the share sheet; home-screen quick actions; universal links.
>
> User-generated content: every message has a ⋯ menu with Report; users can be blocked from the conversation menu; admins review reports in Admin → Reports within 24 hours. Messaging is disabled for the demo account because chat holds real team conversations, so a screen recording of push notifications, reporting, blocking and photo upload is attached: [VIDEO LINK].
>
> Account deletion: Account → Delete account (in-app, immediate). Policy: /delete-account.

**Before submitting, record that video** (1–2 min, on a real phone with your own accounts). Upload it as an unlisted YouTube or Drive link and paste it above. It should show:
- a push notification arriving and opening the thread
- ⋯ → Report on a message
- Block from the conversation menu
- attaching a photo with the camera
- Admin → Reports
- App lock (Face ID)

The demo account is read-only and has no chat, so without this the reviewer can't see these features and is likely to ask for it.

Sign-in required: yes. Contact: contact@kagusoftware.com.

**Google Play → App content → App access:** "All or some functionality is restricted" → add the same demo credentials and instructions.

## 8. Listing text

**Name:** KaguOs
**Subtitle (iOS, 30 chars):** Kagu Software's workspace
**Short description (Play, 80 chars):** The private workspace for Kagu Software's team and clients.

**Description (EN):**
> KaguOs is the private workspace of Kagu Software. Team members plan and track projects, run debugging and testing boards, learn together and message each other. Clients follow their project's progress, send the inputs we need and see invoices and payment plans in one place.
>
> • Real-time messages with push notifications
> • Project progress, milestones and links for clients
> • Debug and testing boards with photo attachments
> • Optional Face ID / fingerprint lock
> • English and Arabic for clients
>
> KaguOs is invite-only: accounts are created by Kagu Software.

**Description (AR):**
> ‏KaguOs هو مساحة العمل الخاصة بـ Kagu Software. يخطّط أعضاء الفريق للمشاريع ويتابعونها، ويديرون لوحات التصحيح والاختبار، ويتعلّمون معًا ويتراسلون. ويتابع العملاء تقدّم مشاريعهم، ويرسلون المدخلات المطلوبة، ويطّلعون على الفواتير وخطط الدفع في مكان واحد.
>
> • رسائل فورية مع إشعارات
> • تقدّم المشروع ومراحله وروابطه للعملاء
> • لوحات تصحيح واختبار مع إرفاق الصور
> • قفل اختياري ببصمة الوجه أو الإصبع
> • الإنجليزية والعربية للعملاء
>
> ‏KaguOs بالدعوة فقط: تُنشئ Kagu Software الحسابات.

**Category:** Business (Apple: Business; Play: Business). **Keywords (iOS):** workspace,projects,team,clients,studio,messages

**URLs** (replace the domain):
- Privacy policy: `https://YOUR-DOMAIN/privacy`
- Support: `https://YOUR-DOMAIN/support`
- Marketing (optional): https://kagusoftware.com
- Account deletion (Play): `https://YOUR-DOMAIN/delete-account`

**Screenshots:**
- iPhone 6.9" (1320×2868) and 6.5" (1284×2778).
- Android phone, at least 2.
- Take them from the demo account so no real data shows.

## 9. Privacy questionnaires

**Apple, App Privacy:**
- Tracking: **No**.
- Data **linked to the user**, used for **App Functionality** only:
  - Contact Info: Name, Email Address
  - User Content: Emails or Text Messages (in-app messages), Photos or Videos, Other User Content (files, notes, form answers)
  - Identifiers: User ID; Device ID (push token)
  - Financial Info: Other Financial Info (invoices and payment records)
- Data **not linked**: Diagnostics, Performance Data (Vercel Speed Insights, page speed only).

**Google, Data safety:**
- Collected:
  - Personal info: Name, Email address, User IDs
  - Financial info: Other financial info
  - Messages: Other in-app messages
  - Photos and videos: Photos
  - Files and docs
  - App info and performance: Diagnostics
  - Device or other IDs
- Purpose: App functionality (diagnostics: Analytics).
- Shared with third parties: **No** (processors acting on our behalf don't count).
- Encrypted in transit: **Yes**.
- Users can request deletion: **Yes**, in-app plus the URL above.

**Age rating:** both stores ask about user-to-user communication. Answer **yes** (private messaging with report/block). There is no other mature content.

## 10. Things you must keep doing after launch
- **Act on reports within 24 hours** (Admin → Reports). The terms and the review notes promise it.
- Keep `/privacy` true when processors or data change. It's `src/lib/legal.ts`.
- Re-run `npm run review:account` if a reviewer deletes the demo account.
