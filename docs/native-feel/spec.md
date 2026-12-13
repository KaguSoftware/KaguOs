# Kagu OS: make it feel like a native iPhone app + full-width live-talk particles

Target: iPhone at 375–390px, both in mobile Safari / home-screen PWA and inside the Expo WebView (mobile/). Keep the dark, premium look and the existing tokens in globals.css. Desktop (md+) must not regress.

## Part 1 — Stop it feeling like a website

### 1. Kill zoom completely
- Viewport (src/app/layout.tsx): add maximumScale: 1 and userScalable: false. The comment there says zoom is kept for WCAG 1.4.4. I'm overriding that on purpose, because Account → Text size is the accessibility path. Update the comment to say so.
- Global CSS: `touch-action: manipulation` on html (kills double-tap zoom and the 300ms delay).
- iOS focus-zoom: every text field must compute to ≥16px on touch devices. Fix at the source:
  - components/ui/input.tsx (Input, Textarea: text-sm today), number-input, typed-inputs, color-picker hex (12px), dropdown search fields, command-palette input.
  - Raw fields: messages/composer.tsx textarea (15px, the most-used field), assistant/draft-card.tsx (13px), debug board search, debug focus-hero "Find a board" (13px), debug brainstorm row inputs, learn goal-list-editor, admin user-row (h-8 13px), shell/showcase password (13px).
  - Do it under `@media (hover: none)` (the `touch:` variant already exists) so desktop density stays.
- Lightbox (ui/lightbox.tsx) is the one place pinch-zoom on an image is acceptable. Use JS pinch on the image only, not page zoom.

### 2. Touch behaviour
- Global: `-webkit-tap-highlight-color: transparent`, `overscroll-behavior-y: none` on body (no rubber-band showing blank background), keep `-webkit-text-size-adjust: 100%`.
- Every tappable control gets an `active:` pressed state (slight dim/scale). Today `hover:` is the only feedback, and Tailwind v4 never fires it on iPhone, so taps feel dead. Start with the button primitives, tab-strip, segmented, dropdown rows, date/time cells, the top bar icons and list rows.
- `select-none` plus `-webkit-touch-callout: none` on chrome: nav links, top bar, tab labels, segmented, page titles, buttons, notification rows. Message and content text stays selectable.
- Light haptics (lib/native-bridge.ts `haptic()` already exists) on tab/nav taps, segmented changes, toggles, confirm actions and sending.
- `background-attachment: fixed` on body (globals.css) is janky on iOS. Move the gradient to a fixed pseudo-element.

### 3. Tap targets: 44px minimum on touch
- Root cause is lib/utils.ts buttonSizes: sm = h-7 (28px), md = h-9 (36px). On touch: md → 44px, sm → 36px visual with a 44px hit area. Input height → 44px.
- Then fix the bare-icon offenders that bypass Button. These are p-1/p-0.5 around 12–14px icons, so 18–26px targets:
  - phone top bar search/menu/bell/status (32px, mixed sizes, so make them one 44px box and one icon size)
  - toast dismiss (about 18px)
  - date-picker day cells (28px) and arrows (24px)
  - dropdown and time-picker rows (32px)
  - emoji cells (28px), color swatches (24px)
  - pinboard edit/unpin (20px), reminders delete
  - chat thumbs, composer dismiss X's (24px)
  - debug focus-hero / board-order / task-notes / brainstorm row actions (20px)
  - learn goal-list-editor / stage-rail / show-more
  - testing group-tree icons
  - comms/work/links bare trash and pin icons
  - admin access toggles (20px)
  - the date/time-picker clear X, which is a `span role=button` inside a `<button>`, so also fix that invalid nesting
- Where a row has 3–5 tiny icon buttons, replace them with a single ⋯ that opens an action sheet (or swipe actions):
  - finance transaction rows
  - debug focus rows
  - learn goal rows
  - testing group headers
  - client-portal-editor rows
- Text-only back links ("← Back", "All contacts", about 18px tall) on contracts/[id], posts/[id], comms/[id], learn/[id], projects/[id] and the legal pages: replace with the nav-bar back button (below).

### 4. Navigation: app shell, not site header
- Team app (shell/sidebar.tsx, phone part): replace hamburger + full-screen menu with a bottom tab bar (translucent, safe-area padded, 5 tabs max). The 12 destinations are grouped by job:
  | Tab | Contains | Inside the tab |
  |---|---|---|
  | Home | Dashboard | as today |
  | Build | Work · Debug · Testing | segmented control under the nav bar to switch; remembers the last one used |
  | Messages | Messages | unread badge on the tab |
  | Business | Management · Marketing · Comms | segmented control, same pattern as Build |
  | More | Assistant (admins) / Urgent (members), Learn, Admin, Account & status, Search, legal | iOS grouped list, not a sheet |
  - The bar adapts to each person's section access (NAV filter at sidebar.tsx ~610): a group with no accessible sections is hidden. A group with exactly one goes straight to it and takes that section's name and icon (e.g. a member with only Debug sees "Debug", not "Build" with a one-item switcher). With fewer tabs the bar just has fewer.
  - Tab icon and selected tint use the section accent (lib/section-accent.ts). A group tab uses the accent of whichever section inside it is active.
  - Tapping the active tab again scrolls to the top / pops back to the group's root, like iOS.
  - The segmented switcher must not be a page navigation that fades or reloads. Switching is instant (see §8).
  - Desktop sidebar stays exactly as it is.
- Client portal (portal/portal-sidebar.tsx): it has only 4 destinations, so use a bottom tab bar and drop the drawer.
- Top bar becomes an iOS nav bar: current page title (not the "KaguOs" logo), back chevron on sub-routes, one or two 44px actions on the right, translucent `bg-surface/80 backdrop-blur` with a hairline border that only appears on scroll.
- PageHeader (shell/page-header.tsx): today it is a 34px uppercase title + rule + description + mb-8, so about 150px before content. On phone, compact it into the nav bar title (or a large title that collapses on scroll). Header actions that currently wrap onto their own line (Comms, Work, Finance "New recurring / New transaction", Assistant chats "New chat") become a "+" in the nav bar, or an action sheet when there are several.
- Messages thread page has its own second header under the top bar. Merge them into one bar.
- Drop the web-footer habits on phone: legal links at the bottom of the menu, and the client portal's owner/tagline footer. Move the portal's language toggle row into Account or the nav bar.

### 5. Overlays become bottom sheets on phone
These are floating desktop popovers today. On phone, each should be a bottom sheet with a grabber, swipe-down to dismiss, safe-area bottom padding, and a real background scroll lock (position-fixed body, not just overflow hidden):
- ui/dropdown.tsx: 224px floating list, clipped by overflow parents, and it auto-focuses its search (which pops the keyboard) when it has 6+ options. On phone use an action-sheet list with no auto-focus.
- ui/date-picker.tsx: left-anchored 16rem popover that runs off-screen when the trigger is on the right.
- ui/time-picker.tsx: always opens downward, and scrollIntoView jumps the page.
- ui/emoji-picker.tsx: w-max left-anchored.
- shell/notification-bell.tsx: w-80 dropdown hung off the bell, lopsided on phone. Use a full-height sheet.
- shell/sidebar-presence.tsx StatusModal: centered desktop dialog with 90vh. Make it a sheet like the TeamSheet next to it, and give TeamSheet's grabber real swipe-to-dismiss.
- shell/command-palette.tsx: ⌘K spotlight card whose only close on phone is tapping the backdrop. Make it a full-screen search with a Cancel button.
- debug board filters popover and ⋯ board actions menu: sheet / action sheet.
- portal system-columns step detail (right drawer): bottom sheet.
- ui/create.tsx CreateOverlay / CreatePage: iOS modal pattern with a sticky top bar (Cancel / title / Save) or a full-width primary button pinned to the bottom with the safe-area inset. Today the 28px X sits in the flow and Submit is a small left-aligned button at the end of the form.
- ConfirmButton's "Click again to confirm": use a native-style confirm action sheet on phone.

### 6. Layout fixes, screen by screen
- Tab strips (ui/tab-strip.tsx) have no overflow handling. marketing/clients/[id] (6 tabs, about 490px) and the assistant tabs (about 344px in a 343px column) overflow the page sideways. Make them horizontally scrollable (scrollbar-none + edge mask like debug's) or a segmented control.
- Tables become list cells on phone:
  - work/panels.tsx projects (6-column table, side-scroll)
  - management finance transactions (7 columns, actions off-screen)
  - portal finance invoices (min-w 38rem with a "scroll →" hint, client-facing so highest priority)
  - work intake-review (min-w 42rem)
  - Use two-line cells (title + amount/status, meta below) with a chevron that taps through to detail.
- Ragged flex-wrap rows become fixed two-line cells: comms contact rows, marketing client rows, finance recurring rows (w-24/w-28 spans leave holes), testing case rows (title squeezed to about 100px by the w-[4.75rem] badge and three icon buttons).
- Dashboard: "needs you" chips and "New …" quick actions wrap into ragged 26–30px blocks. Make them one horizontal scroll row of 44px chips. Remove the "more with ⌘K" hint on touch. Pinboard actions overlap note text on touch (no right padding).
- Management finance: 5 KPI tiles stack one per row (about 450px before any chart), so use 2 columns. Cash-flow chart: 6 months or larger ticks. Breakdown chart: YAxis width 150 is 45% of the screen, so shrink it and add a right margin so labels don't clip. PanelHeader title wraps word by word next to the summary and Export, so stack the summary under the title.
- Marketing post board: 4 stacked kanban panels. Use a status segmented control showing one column.
- Work filters: 5 stacked full-width controls before content. Put them behind one "Filter" button that opens a sheet.
- Long strings (emails, URLs, IDs): break-words, or truncate with a way to see the full value. Comms email/phone should be mailto:/tel: links with type="tel" / EmailInput. Reminders and activity text are truncated with no way to read them, so line-clamp-2.
- Gutters: one consistent phone gutter (16px) and vertical rhythm. Today pages are px-4 py-6, CreateOverlay px-6 py-10, the error page nests px-4 + p-6, and the portal has extra pt-4 under its toggle row.
- Daily intro: the 56px uppercase greeting likely clips at 390px ("AFTERNOON,"). On phone, drop the 1.7s full-screen gate. The app opens straight to Home, and the greeting can live in Home's header instead.

### 7. Safe areas and the keyboard
- app/(app)/layout.tsx main and app/(client)/layout.tsx have no bottom/left/right safe-area padding, so the last row sits under the home indicator. The tab bar fixes the bottom on most screens. Make sure everything else pads.
- Messages composer (messages/composer.tsx, messages/layout.tsx): no safe-area bottom, no keyboard handling, and a fixed 100dvh pane, so the keyboard covers it. Reuse the assistant's `useKeyboardInset` / `--kb` approach, which already works.
- Toasts are fixed to the bottom, so they cover both composers and sit behind the keyboard. On phone, drop them from the top like an iOS banner, with swipe to dismiss and line-clamp on DM popups.
- Don't auto-focus on touch: messages thread, pinboard composer, login email, dropdown search. On iPhone it pops the keyboard uninvited.
- Composers: set enterKeyHint. On touch, Return inserts a newline and the send button sends (debug task-notes, messages, brainstorm, testing quick-add, learn proof-block). Remove "Shift+Enter / Ctrl+Enter / ⌘↵" hints on touch.

### 8. Transitions and loading: no "page reload" feeling
- app/(app)/template.tsx wraps every route in a 250ms fade, and PageHeader replays a 650ms title rise + rule wipe each time. Together they make every tab switch look like a page load. Make navigation instant on phone and desktop: no route fade, no title replay on tab or segment switches. Drill-ins on phone can get a short (≤250ms) push-slide at most. Also, animate-page-in's `both` fill leaves a transform on the wrapper, which breaks `position: fixed` inside pages, so fix that (it matters for Part 2).
- app/(app)/loading.tsx: one generic 3-block skeleton for every route. Use per-route skeletons that match each screen's layout, or keep the old screen with a thin top progress bar.
- tabbed-panels re-fades content on every tab switch: make it instant.
- Phone menu takes about 1.2s to fully settle. It goes away with the tab bar anyway. Any remaining sheet should open in about 300ms.

### 9. Copy that gives away "website"
"Click or press any key" (daily intro), "Click again to confirm/reset", "Desktop notifications … browser's site settings" shown inside the native app (account/alerts-form.tsx; hide it when isNativeApp), keyboard hints (⌘K, esc, Enter/Shift+Enter, Ctrl+Enter, ⌘↵), and any title= tooltip that's the only place information lives (color swatch names, segmented short labels, reminders due date, chat tool errors, testing result buttons that are icon-only below md). Say "Tap", and show the information visibly on touch.

### 10. Native shell (mobile/App.tsx), included, needs a new app build
Bump the app version, and keep the bridge copy (mobile/src/bridge.ts ↔ src/lib/native-bridge.ts) in sync if it changes.
- pullToRefreshEnabled reloads the whole WebView (blank flash, full re-boot). Replace it with a web-side pull-to-refresh that calls router.refresh(), or turn it off.
- Set hideKeyboardAccessoryView (removes the ‹ › Done bar), keyboardDisplayRequiresUserAction={false} (so programmatic focus actually raises the keyboard), and bounces={false} or overscroll handled on the web side.
- Long-press on links shows the raw-URL sheet even with allowsLinkPreview={false}. Handle it with the touch-callout CSS above.

## Part 2 — Live-talk particles: full-width field

Today: components/assistant/live-orb.tsx is a 48×48 canvas with 42 particles in a circle, mounted inline at the left of a row inside the sticky composer form (live-talk-button.tsx), next to the 28px "End" button and the status label.

New behaviour:
- A full-width particle field across the whole screen width, anchored to the bottom of the visible area. Particles rise from the bottom edge and fade to fully transparent by the vertical midpoint. Nothing is drawn above halfway. Soft, glowing, small dots, not a circle.
- Keep the four state colours from the existing CSS vars: connecting = --danger, listening = --primary, thinking = --amber, speaking = --info. Cross-fade colour over about 300–400ms on state change instead of snapping.
- Each state should still feel different within the new shape:
  - connecting: sparse, slow, dimming in and out
  - listening: density and rise speed follow the mic level
  - thinking: faster, tighter upward stream
  - speaking: pulses/waves rising from the bottom
- Implementation requirements:
  - Render it via a portal to document.body, `position: fixed; inset-x: 0; pointer-events: none`. A fixed element inside the page won't anchor to the screen because of the template transform.
  - Bottom is `var(--kb, 0px)` and height is half of the visible area above the keyboard. use-keyboard-inset.ts only writes --kb on the chat root today, so also write it on documentElement.
  - It sits above the composer visually but never blocks taps. The composer background stays readable (gradient fade or a translucent composer). The live transcript lines must not end up unreadable behind the particles, so add bottom padding or a fade while live.
  - Canvas sized with ResizeObserver at devicePixelRatio capped at 2, smooth 60fps on iPhone: one canvas, pre-allocated particles, no per-frame allocations, pause when the tab is hidden. Reduced motion shows a still gradient/frame in the state colour.
  - Phone and desktop both. On md+ it spans the full content area to the right of the sidebar rail (left edge follows the rail's collapsed/expanded width), still bottom to midpoint.
  - The status label ("Listening", "Thinking…") and End button stay visible and readable, with End at 44px.

## Order of work (all of it is in scope)
1. Zoom + touch basics (§1, §2)
2. Tap-target sizes in the primitives (§3)
3. Tab bar + nav bar + compact header (§4), with instant transitions (§8) at the same time
4. Bottom sheets (§5)
5. Keyboard, safe areas, toasts (§7)
6. Particles (Part 2)
7. Screen-by-screen layout + copy (§6, §9)
8. Native shell (§10)
Run lint/tests after each step and commit per step.

## When you're done
Tell me what you changed (grouped like the sections above), which screens you checked at 375/390px, what you deliberately didn't change, and anything you weren't sure about.
