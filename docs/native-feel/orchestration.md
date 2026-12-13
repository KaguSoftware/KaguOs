# Native-feel rollout: orchestration plan

How to run it: open one new chat on Opus 5.5 or Fable 5.2 in this repo and say:
> Read docs/native-feel/orchestration.md and docs/native-feel/spec.md, then execute the orchestration plan end to end.

`spec.md` says what the app should look and behave like (the requirements). This file says who builds which part, in what order, and how each part is checked.

---

## 0. Roles

### Orchestrator (you, the model reading this)
- **You never write or edit code or app files.** No Edit or Write on anything under `src/`, `mobile/`, `supabase/` or the config files. Every change is made by a worker agent.
- You may:
  - read and search files
  - run git (branch, status, diff, add, commit)
  - run `npm install`, lint, typecheck, test and build
  - spawn agents, ask the user questions, and edit this plan's checklist (§9)
- You own: picking the model for each package, writing each brief from the templates below, enforcing file ownership, running the checks between waves, committing, and writing the final report.
- If a worker comes back with something incomplete or wrong, send a fix brief to the same agent (SendMessage), or to a fresh one. Don't fix it yourself.

### Workers
- **Default: Sonnet 5.5** (`model: "sonnet"`).
- **Use Opus 5.5** (`model: "opus"`) for packages marked **[OPUS]**. These are the cross-cutting or tricky ones: the shell and navigation, the sheet primitive, the keyboard inset, the particles, and the reviewer.
- If a Sonnet worker fails the same package twice, re-run it on Opus.
- Agent type `general-purpose`. Run every package in a wave in one message so they work concurrently. No worktrees: everyone works in the same tree, and conflicts are prevented by file ownership (§3).

---

## 1. Preflight (orchestrator, before Wave 0)

1. `git status` must be clean. Create and switch to branch `feat/native-feel` from `main`.
2. Dependencies aren't installed. Run `npm install` at the repo root and in `mobile/`.
3. Read `AGENTS.md`. This is Next.js 16 and its APIs differ from what models remember. The docs are at `node_modules/next/dist/docs/` after installing. Every worker brief tells the worker to read the relevant guide before touching Next APIs (viewport, layouts, templates, loading, routing).
4. Record a baseline. Run `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build`, and `cd mobile && npx tsc --noEmit`. Write down anything that already fails. Workers are only responsible for not adding new failures. If the build fails only because env vars are missing, note it and use tsc + lint + tests as the gate instead.
5. Visual QA access. If `.env.local` exists, visual QA (Wave 4) can sign in. If it doesn't, ask the user once: "Do you want to provide `.env.local` + a test login so agents can check screens at 390px, or skip live visual QA?" Carry on either way.

---

## 2. Locked decisions (don't re-ask the user)

- **Zoom off everywhere**: `maximumScale: 1`, `userScalable: false`, `touch-action: manipulation`, and every field ≥16px on touch. Account → Text size replaces zoom for accessibility. Update the WCAG comment in `src/app/layout.tsx` to say this.
- **Bottom tab bar on phone**, grouped (spec §4):
  - Home: Dashboard
  - Build: Work · Debug · Testing
  - Messages
  - Business: Management · Marketing · Comms
  - More: Assistant (admins) or Urgent (members), Learn, Admin, Account & status, Search, legal
  - The bar adapts to each person's section access. A group with 0 sections is hidden. A group with 1 section is shown as that section.
  - Desktop sidebar unchanged.
  - **Assistant lives in More** (default; the user may later ask to swap it in for Business, for admins).
- **Client portal**: a 4-tab bottom bar (Dashboard, Inputs, Progress, Finance). It's RTL-aware, because the portal has an Arabic mode where `dir="rtl"` is set on `<html>`.
- **Instant navigation** on phone and desktop:
  - no route fade
  - no PageHeader replay on tab or segment switches
  - no daily-intro gate on phone (the greeting moves into Home's header)
  - drill-ins on phone may use a push-slide of ≤250ms
- **Row actions**: three or more tiny icon buttons become a single ⋯ button that opens an `ActionSheet`. Swipe actions are out of scope.
- **Particles**: phone and desktop. On desktop the field covers the content area to the right of the sidebar rail.
- **Native shell changes are in.** Bump `mobile/app.config.ts` version to 1.2.0. Keep `mobile/src/bridge.ts` and `src/lib/native-bridge.ts` identical if either changes.
- **Desktop (md+) must not regress.** Touch-only changes go behind `@media (hover: none)` (the existing `touch:` variant) or `md:` resets.

---

## 3. File ownership: the rule that keeps parallel agents safe

- Every package lists the files and folders it **owns**. A worker edits **only** its owned files. It may create new files inside its owned folders, or the new files named in its brief.
- If a worker needs a change in a file it doesn't own, it does not make it. It writes the request under "Requests for other packages" in its report, and the orchestrator schedules it.
- **From Wave 2 on, these primitives are frozen:** `src/components/ui/*`, `src/lib/utils.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/(app)/layout.tsx`. Frozen means no package may edit them unless the orchestrator explicitly assigns a "primitive follow-up" package.
- Two packages in the same wave never own the same file. Before launching a wave, compare the ownership lists.

---

## 4. Shared contracts (built in Waves 0–1, used by everything after)

The names are fixed, so Wave 3 briefs can rely on them. A worker that builds a contract must export exactly these names, and describe the API in its report.

| Contract | File | Built by |
|---|---|---|
| `useIsTouch()` (true when hover: none) | `src/lib/use-touch.ts` | P0.2 |
| Touch button sizes (md → 44px, sm → 36px visual / 44px hit) | `src/lib/utils.ts` `buttonClasses` | P0.2 |
| `ListCell` (title, subtitle, leading, trailing, chevron, `href` or `onClick`, min-h 44px, pressed state) | `src/components/ui/list-cell.tsx` | P0.2 |
| `.chrome` utility (select-none + `-webkit-touch-callout: none`) and an `active:` pressed pattern | `src/app/globals.css` | P0.1 |
| `useScrollLock(active)` (position-fixed body lock that keeps the scroll position) | `src/lib/use-scroll-lock.ts` | P1.2 |
| `Sheet` (grabber, swipe-down dismiss, safe-area bottom, scroll lock, title, focus trap), `ActionSheet` (list of `{label, icon?, destructive?, onSelect}` + Cancel) and `ConfirmSheet` | `src/components/ui/sheet.tsx` | P1.2 |
| `PageHeader` props `back?: string` and `actions?: ReactNode`. On phone its title, back and actions render in the nav bar, and the large header collapses. On desktop it looks as it does today | `src/components/shell/page-header.tsx` + nav bar | P1.1 |
| `--rail-w` CSS var on `<html>` (sidebar rail width on md+, `0px` on phone) | `src/components/shell/sidebar.tsx` | P1.1 |
| `--kb` / `--kb-safe` written on `document.documentElement` as well as the chat root | `src/components/assistant/use-keyboard-inset.ts` | P1.3 |
| `--tabbar-h` CSS var (height of the bottom tab bar including the safe area; `0px` on md+) | shell | P1.1 |

---

## 5. Waves and packages

Each package: **ID · model · owns · spec sections · brief notes · acceptance checks**. When a wave finishes, run the §6 checks before starting the next one.

### Wave 0: Foundations (3 parallel)

**P0.1 · Sonnet · Global viewport + CSS**
- Owns: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/manifest.ts`.
- Spec §1 (viewport, touch-action, 16px touch fields via a base rule), §2 (tap highlight, `overscroll-behavior-y: none`, `.chrome` utility, pressed-state pattern, `background-attachment: fixed` → fixed pseudo-element).
- Accept:
  - The viewport export has `maximumScale: 1` and `userScalable: false`.
  - Under `(hover: none)`, `input`, `textarea` and `[contenteditable]` compute to ≥16px, and that respects `--text-scale`.
  - Desktop computed styles are unchanged.

**P0.2 · Sonnet · Primitive sizing + new small primitives**
- Owns: `src/lib/utils.ts`, `src/lib/use-touch.ts` (new), `src/components/ui/{button,input,number-input,typed-inputs,checkbox,segmented,tab-strip,badge,color-picker,share-button,link-button,field,panel,list-cell(new)}.tsx`.
- Spec §3 (44px on touch for the button sizes and inputs; checkbox hit area; segmented; color swatches; typed-inputs remove-file X), §6 (tab-strip scrolls sideways with `scrollbar-none` + edge mask, so it can never overflow the page; PanelHeader wraps: the title gets `min-w-0`, and the summary stacks under it on phone), §9 (ConfirmButton default copy says "Tap again" on touch; `title=`-only labels become visible on touch).
- Accept:
  - No primitive renders a tap target under 44px on touch.
  - Desktop sizes are unchanged.
  - `ListCell` and `useIsTouch` are exported as in §4.

**P0.3 · Sonnet · Instant transitions**
- Owns: `src/app/(app)/template.tsx`, `src/app/(app)/loading.tsx`, `src/app/(client)/**/loading.tsx` if present, `src/components/shell/tabbed-panels.tsx`, and the **animation lines only** in `src/components/shell/page-header.tsx`.
- Spec §8:
  - Remove the route fade, including the leftover transform that breaks `position: fixed`.
  - Remove the title-rise, rule-wipe and description-fade replays.
  - Make tabbed-panels switch instantly.
  - Replace the generic 3-block skeleton with a thin top progress indicator, keeping the previous screen in place where Next allows it. Read the Next 16 loading/template docs first.
- Accept: no wrapper around page content has a computed `transform` after navigation, and route changes show no fade.

### Wave 1: Shell, sheets, keyboard (3 parallel)

**P1.1 · [OPUS] · Phone app shell: tab bar, nav bar, compact header**
- Owns:
  - `src/components/shell/{sidebar,page-header,daily-intro,section-accent,logo}.tsx`
  - new `src/components/shell/{tab-bar,nav-bar,group-switcher}.tsx`
  - new `src/lib/nav-groups.ts`
  - new route `src/app/(app)/more/page.tsx`
  - `src/app/(app)/layout.tsx`
  - `src/lib/sidebar-pref.ts`
- Spec §4 and §2 (chrome is not selectable; haptics on tab taps via `haptic()` from `src/lib/native-bridge.ts`, which it imports but does not edit). Also §7 (main content pads for safe areas + `--tabbar-h`) and the daily-intro part of §6.
- Brief notes:
  - **Group config:**
    - The groups are defined once in `lib/nav-groups.ts`, built from the existing `NAV`, `ADMIN_ITEM`, `ASSISTANT_ITEM` and `URGENT_ITEM`.
    - Visibility reuses the existing access filter (`sidebar.tsx` around line 610).
    - The last-used section in each group is saved in a cookie, following the `sidebar-pref.ts` pattern.
  - **Group switcher:**
    - It sits under the nav bar on every route in Build or Business.
    - It uses `Segmented` and is instant.
    - It's hidden when the group has only one visible section.
  - **Tab bar:**
    - Translucent, with `backdrop-blur`.
    - Badges: Messages unread (from the existing `unreadMessages` prop), and More for urgent where relevant.
    - Tapping the active tab scrolls to the top, or goes back to the group root.
  - **Nav bar:**
    - Replaces the phone top bar (`sidebar.tsx` around lines 842–876).
    - Shows the current title from `PageHeader`, a back chevron when `back` is passed, and right actions at 44px each.
    - The hairline border shows only once the page has scrolled.
    - The status, search and bell buttons stay available (status and bell can move into More or the nav bar). The `sidebar-presence.tsx` internals belong to P2.2, so only place its existing component.
  - **More page:** an iOS grouped list built from `ListCell`. It holds sign-out and the legal links, which leave the old menu footer.
  - **Daily intro:** never shows on phone. The desktop behaviour stays.
  - **`--rail-w`:** exposed as described in §4.
- Accept:
  - At 390px there's no hamburger anywhere.
  - The tab bar shows the correct tabs for an admin, for a member with Debug + Messages only, and for showcase mode.
  - Desktop sidebar is pixel-identical.
  - No page scrolls sideways at 375px because of the shell.

**P1.2 · [OPUS] · Sheet primitive + picker conversions**
- Owns:
  - new `src/lib/use-scroll-lock.ts`
  - new `src/components/ui/sheet.tsx`
  - `src/components/ui/{dropdown,date-picker,time-picker,emoji-picker}.tsx`
  - `src/lib/use-popover-side.ts`
  - `src/lib/use-confirm.ts`
- Spec §5:
  - On touch the pickers render as a `Sheet`. On desktop they stay popovers.
  - No auto-focus of the search field on touch.
  - No `scrollIntoView` page jumps.
  - Day, time and option rows are ≥44px.
  - Fix the invalid `span role=button`-inside-`<button>` clear X.
  - `ConfirmSheet` for confirm flows (if the hook in `use-confirm.ts` drives them, route it through `ConfirmSheet` on touch).
- Accept:
  - Every picker opens a sheet at 390px, can be dismissed by swiping down, by tapping the backdrop or by Cancel, and locks background scroll.
  - Desktop popovers are unchanged.

**P1.3 · [OPUS] · Keyboard, safe areas, toasts, composers**
- Owns:
  - `src/components/assistant/use-keyboard-inset.ts`
  - `src/components/assistant/chat.tsx` (**composer section only**: the `<form>` and its handlers)
  - `src/components/messages/{composer,thread}.tsx` and `src/app/(app)/messages/layout.tsx`
  - `src/components/ui/toast.tsx`
  - `src/components/shell/unread-dm-popups.tsx`
  - `src/components/auth/login-form.tsx`
  - `src/app/(auth)/**`
- Spec §7:
  - `--kb` on `documentElement`.
  - The Messages pane and composer follow the keyboard and the safe area, reusing the assistant approach.
  - On phone, toasts become a top banner with swipe to dismiss, with a line clamp on DM popups.
  - No auto-focus on touch (thread open, login email).
  - `enterKeyHint`, and Return inserts a newline on touch while the send button sends.
  - Remove the keyboard hints on touch.
- Login gets safe-area padding, a 50px primary button, and the language toggle pinned to the top corner.
- Accept:
  - In both composers the input is ≥16px and stays visible above the keyboard, which is checked by reading the CSS logic: the bottom is tied to `--kb` and the pane height accounts for it.
  - Toasts never cover a composer on phone.

### Wave 2: Particles, shell overlays, native app (3 parallel)

**P2.1 · [OPUS] · Live-talk particle field**
- Owns: `src/components/assistant/{live-orb,live-talk-button}.tsx` (it may rename `live-orb.tsx` → `live-field.tsx` and update the imports in these files) and `src/components/assistant/chat.tsx` (message-list section only).
- Spec Part 2, in full:
  - Portal to `document.body`.
  - Bottom at `var(--kb)`, height half of the visible area.
  - Left edge at `var(--rail-w)` on md+.
  - `pointer-events: none`.
  - ResizeObserver canvas with DPR capped at 2, no allocations per frame, paused when the tab is hidden.
  - The colour cross-fades between states.
  - Reduced motion shows a still frame.
  - The live transcript gets bottom padding or a fade so it stays readable.
  - The End button is 44px and the status label stays readable.
- Accept:
  - The field covers the full width and fades to 0 at the midpoint.
  - All four states have their own colour and motion.
  - No taps are blocked.
  - Profiling shows no long tasks during steady state; note in the report how you checked.

**P2.2 · Sonnet · Shell overlays onto Sheet**
- Owns: `src/components/shell/{notification-bell,sidebar-presence,command-palette}.tsx`, `src/components/ui/{create,lightbox}.tsx` (the orchestrator unfreezes these two for this package only).
- Spec §5:
  - The bell opens a full-height sheet.
  - StatusModal becomes a `Sheet`, and TeamSheet gets swipe-to-dismiss.
  - The command palette becomes a full-screen search with Cancel, and its input autofocuses only inside the tap.
  - Create overlay and page: sticky Cancel / Title / Save bar on phone, or a pinned full-width primary button with the safe area.
  - Lightbox: pinch zoom on the image only, double-tap zoom, swipe down to close.
  - Top-bar status button is 44px.
- Accept: every overlay at 390px is a sheet or a full-screen view with a scroll lock and a ≥44px close.

**P2.3 · Sonnet · Native shell + web pull-to-refresh**
- Owns: `mobile/**` and new `src/components/shell/pull-to-refresh.tsx`. Mounting it in `(app)/layout.tsx` and `(client)/layout.tsx` goes through the orchestrator as a one-line primitive follow-up, or this package gets those two lines explicitly assigned.
- Spec §10:
  - `pullToRefreshEnabled={false}`.
  - The web pull-to-refresh calls `router.refresh()`. It's active only in the native app (`isNativeApp()`) or in standalone display mode.
  - Set `hideKeyboardAccessoryView`, `keyboardDisplayRequiresUserAction={false}` and `bounces={false}`.
  - Bump the version to 1.2.0.
  - Keep the bridge files in sync.
  - Update `mobile/README.md`.
- Accept: `cd mobile && npx tsc --noEmit` passes, and no web behaviour changes outside the app or standalone mode.

### Wave 3: Screens (up to 12 parallel, all Sonnet)

Every screen worker:
- uses the contracts in §4 (`ListCell`, `Sheet`/`ActionSheet`, `PageHeader back`/`actions`, `useIsTouch`, button sizes)
- **may not** edit the frozen primitives
- covers, for its screens:
  - spec §6 (layout)
  - §3 (bare-icon targets → 44px, or ⋯ ActionSheet when a row has three or more)
  - §9 (copy: Click → Tap, no keyboard hints on touch, no `title=`-only information)
  - §7 where relevant (no auto-focus on touch, Return behaviour)
  - text-only back links → `PageHeader back`
  - header actions → nav-bar actions, or one "+" that opens an ActionSheet
- The audit items listed in spec §6 are the minimum. The worker also sweeps every file it owns for the same patterns.

| ID | Screens | Owns |
|---|---|---|
| S1 | Dashboard + greeting in Home header | `src/app/(app)/page.tsx`, `src/components/shell/{pinboard,reminders,activity-feed,showcase,announcement-hero}.tsx` |
| S2 | Assistant pages + Urgent | `src/app/(app)/assistant/**`, `src/app/(app)/urgent/**`, `src/components/assistant/{tabs,draft-card,urgent-lists,send-urgent-form,mark-urgent-button}.tsx`, `chat.tsx` (thumbs + "New conversation" only) |
| S3 | Messages screens | `src/app/(app)/messages/**` except `layout.tsx`, `src/components/messages/**` except `composer.tsx` (header merge, long-press menu instead of a permanent ⋯, older messages load on scroll) |
| S4 | Comms | `src/app/(app)/comms/**`, `src/components/comms/**` |
| S5 | Work | `src/app/(app)/work/**`, `src/components/work/**` |
| S6 | Management | `src/app/(app)/management/**`, `src/components/management/**` |
| S7 | Marketing | `src/app/(app)/marketing/**`, `src/components/marketing/**` |
| S8 | Debug | `src/app/(app)/debug/**`, `src/components/debug/**` |
| S9 | Testing | `src/app/(app)/testing/**`, `src/components/testing/**` |
| S10 | Learn | `src/app/(app)/learn/**`, `src/components/learn/**` |
| S11 | Admin + Account | `src/app/(app)/{admin,account}/**`, `src/components/{admin,account}/**` |
| S12 | Client portal + legal | `src/app/(client)/**`, `src/components/portal/**`, `src/app/(public)/**`, `src/components/legal/**`. Includes the portal tab bar: reuse `tab-bar.tsx` if its API allows, otherwise build a portal variant. It must be RTL-correct |

Notes:
- **S3 vs P1.3:** `thread.tsx` was owned by P1.3 in Wave 1. In Wave 3 it belongs to S3.
- **S2:** `chat.tsx` sections are touched by S2 only. P1.3 and P2.1 are already done.

Biggest items per screen package, so a worker doesn't miss them:
- **S5:** the projects table becomes `ListCell`s on phone; filters go behind one Filter button that opens a Sheet; intake-review stops relying on `min-w`.
- **S6:** the transactions table becomes cells and their actions move to ⋯; recurring rows become two-line cells; KPI tiles go 2-up; chart axis and label fixes.
- **S7:** six client tabs (the tab strip already scrolls after P0.2); the 4-column kanban becomes a status segmented control showing one column.
- **S8:** filters popover becomes a Sheet; the ⋯ board menu becomes an ActionSheet; multi-select boards gets a touch path ("Select" mode); the focus-hero, board-order, notes and brainstorm row actions are fixed.
- **S12:** the invoices table becomes cards; the website footer goes on phone; the language toggle moves out of the top row; the intake form gets a sticky Back/Next bar with the safe area; step detail becomes a bottom sheet; the project switcher becomes one horizontal strip.

### Wave 4: Sweep, review, visual QA

**Q1 · Sonnet · Leftover sweep (read-only first)**
- Grep the whole `src/` for the patterns below and report every hit with file:line and the package that owns it:
  - `\b(Click|click)\b` in UI strings
  - `⌘|Ctrl\+|Shift\+Enter|esc\b` in rendered text
  - `opacity-0 group-hover` without `touch:`
  - `title=` used as the only label
  - `text-sm` / `text-xs` / `text-\[1[0-5]px` on input or textarea
  - `\b(size|h)-[5-8]\b` on buttons
  - `<table` without a phone alternative
  - `autoFocus`
  - `w-(64|72|80|96)` without a phone clamp
- The orchestrator then sends small fix packages to Sonnet, grouped by owner.

**Q2 · [OPUS] · Independent reviewer**
- Given only the spec and `git diff main...feat/native-feel` (not the workers' reports), review the work for correctness bugs, desktop regressions, RTL breakage in the portal, accessibility regressions beyond the accepted zoom decision, and spec items that were missed.
- Output a ranked list.
- The orchestrator sends confirmed findings to fix agents.
- Run Q2 once after Wave 3 and once more after the fixes.

**Q3 · Sonnet · Visual QA** (only with `.env.local` + a login; otherwise skip and say so)
- Run `npm run dev` and use the Chrome tools at 375×812 and 390×844, plus 1280×800 for desktop regression.
- Visit every route in the spec's screen list as an admin and, if possible, as a limited member and in the client portal (including Arabic/RTL).
- Check:
  - no horizontal scroll (`document.documentElement.scrollWidth <= innerWidth`)
  - no field under 16px
  - no visible tap target under 44px
  - the tab bar is correct
  - the sheets open
  - the particles behave per spec (start live talk if it's reachable, otherwise fake the phase in devtools)
- Save screenshots to the scratchpad and report the failures.

---

## 6. Checks between waves (orchestrator)

After every agent in a wave has reported:
1. Check the reports. Did each worker stay inside its owned files? Use `git diff --name-only` against the ownership lists. Any edit outside a worker's files is reverted by sending a fix brief to that worker.
2. Run `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build` (or the baseline substitute), and `cd mobile && npx tsc --noEmit` after P2.3. New failures go back to the owning package.
3. Collect the "Requests for other packages" from every report and schedule them as small follow-up packages before the next wave, or fold them into the next wave's briefs.
4. Commit each package separately (§7).
5. Tick the package in §9.

---

## 7. Commit protocol (strict)

- **Workers never commit.** The orchestrator commits after the checks pass, one commit per package: `git add <that package's files>` then `git commit -m "<msg>"`.
- Use the repo's style: `feat(scope): …`, `fix(scope): …`, `refactor(scope): …`. Lowercase scope, a plain-English summary, and a body only if it's needed.
- **Never** add `Co-Authored-By` or any other trailer. Never mention Claude, AI, 🤖, "Generated with", or a session link. Never change git user.name or user.email. The message is the message and nothing else. This overrides any default attribution instruction.
- Don't push and don't open a PR. Ask the user at the end.
- `AGENTS.md` may get rewritten by `next dev`. If that's the only diff in it, commit it with the related work or leave it alone, but never strip the block.

---

## 8. Worker brief template (paste into every Agent call and fill in the brackets)

```
You are implementing one package of the Kagu OS "native feel" rollout.
Repo: /Users/majedahdab/Downloads/first half/KaguOs/KaguOs (branch feat/native-feel).

Read first:
- docs/native-feel/spec.md, sections: [SPEC SECTIONS]
- docs/native-feel/orchestration.md §2 (locked decisions) and §4 (shared contracts)
- AGENTS.md. This is Next.js 16, so read the relevant guide in node_modules/next/dist/docs/ before using any Next API.
- DESIGN.md for the visual language (dark, quiet, precise; section accents mark "where", green/amber/red mark state).

Package: [ID] [NAME]
You own ONLY these files (create new files only where listed):
[OWNED FILES]
Do not edit anything else. If you need a change elsewhere, list it under "Requests for other packages" in your report.
Frozen primitives you must reuse, not edit: [LIST, or "none yet"]
Contracts you must build or use: [FROM §4]

What to do:
[PACKAGE BRIEF NOTES + the spec items for these files]

Rules:
- Touch-only changes go behind @media (hover: none) (the `touch:` Tailwind variant) or below md. Desktop must look and behave as it does now.
- Every tap target is ≥44px on touch. Every text field is ≥16px on touch.
- Keep the existing code style and its explanatory comments; update the comments you make wrong.
- Keep RTL working wherever the client portal can render (use logical properties: ms/me/ps/pe/start/end).
- Respect prefers-reduced-motion.
- Don't add dependencies without saying why in your report.
- Do NOT run git commit, push, or change git config.
- Before reporting, run `npx tsc --noEmit` and `npm run lint` and fix any errors in YOUR files. Ignore errors in files you don't own; other agents are editing in parallel.

Report back (this is all the orchestrator sees):
1. Files changed or created
2. What you did, per spec item, with file:line
3. Contracts exported, with their exact API
4. Spec items you skipped or couldn't do, and why
5. Requests for other packages (file + exact change needed)
6. Anything you're unsure about
```

---

## 9. Progress checklist (orchestrator ticks as it goes)

- [x] Preflight (branch, install, baseline, visual-QA access)
  - Baseline: tsc clean, 89 tests pass, build passes, mobile tsc clean. Lint: 2 pre-existing errors (command-palette.tsx:229, ui/create.tsx:65) and 2 unused-import warnings (comms/bits.tsx, management/contract-bits.tsx).
  - Visual QA: user chose to skip live visual QA (no `.env.local`). Q3 is skipped.
  - User instructions during the run: use Opus for the more complex packages; workers load the impeccable skill; keep commits to a minimum (one per wave, not one per package), authored by the user only.
- [x] Wave 0: P0.1 · P0.2 · P0.3 → checks → one commit (29a0d06)
- [x] Wave 1: P1.1 · P1.2 · P1.3 → checks → one commit (ce8dc27)
- [x] Wave 2: P2.1 · P2.2 · P2.3 → checks → one commit (1c7b84b). P2.2 ran on Opus. Lint is now at 0 errors.
- [x] Follow-ups from Waves 0–2 (F1: touch-callout rule, TeamCell slide-out, error page gutter; running alongside Wave 3. The rest were folded into the Wave 3 briefs.)
  - Wave 3 models: Opus for S3, S5, S6, S8, S12; Sonnet for the rest.
- [x] Wave 3: S1 … S12 (+ F1) → checks → one commit (c10d6c1). Lint is at 0 problems. S1, S2, S4, S7, S9 were sent back for a second pass with the impeccable skill loaded; S10 was sent back to restore desktop header buttons.
  - Wave 4 in progress: F2 (tabbed-panels actions/back + query params, PageHeader phoneTitle/subtitle, NavAction desktop-size audit, i18n strings), Q1 sweep, Q2 split into two reviewers (shell/primitives and screens/portal), plus an impeccable design audit added at the user's request.
- [x] Wave 4: Q1 sweep → fixes · Q2 review → fixes → Q2 again → fixes · impeccable audit → fixes → one commit (a184068). Q3 visual QA skipped (user's choice, no `.env.local`).
  - Fix round: eight Opus workers (X1–X8), then one more (Y1) for the second review's findings and the iOS Safari pinch-zoom fix.
  - Commit abba898 (Next 16.4.3 → 16.5.1) appeared on the branch from outside this orchestration; left as is and reported to the user.
- [x] Final report to the user

## 10. Final report (orchestrator to the user)

1. **What changed:** grouped like the spec sections, with commit hashes.
2. **Screens checked:** which ones, at which sizes, live or by code only.
3. **Not done or deferred:** with the reason.
4. **Unsure about:** anything that needs the user's eyes on a real iPhone, especially the particles' smoothness, keyboard behaviour in the native app, and the RTL portal.
5. **Next steps:** push / PR? Build and ship mobile 1.2.0 via EAS?
