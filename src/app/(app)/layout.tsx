import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SIDEBAR_COOKIE, TAB_LAST_COOKIE } from "@/lib/sidebar-pref";
import { parseLastSections } from "@/lib/nav-groups";
import { INTRO_COOKIE } from "@/lib/intro-pref";
import { istanbulGreeting } from "@/lib/greeting";
import { todayInIstanbul } from "@/lib/utils";
import { TEXT_SIZE_COOKIE, parseTextSize, textScaleCss } from "@/lib/text-size";
import {
	canAccess,
	canWrite,
	getSessionContext,
	getUserId,
	homeFor,
	isClient,
	isReviewAccount,
} from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { getPresence } from "@/lib/data/presence";
import { getPulse } from "@/lib/data/pulse";
import { getInboxSummary, totalUnread } from "@/lib/data/messages";
import { isFinanceMember } from "@/lib/fin/access";
import { selectOrThrow } from "@/lib/data/query";
import { ChatLiveRefresh } from "@/components/shell/chat-live-refresh";
import { ShellLiveRefresh } from "@/components/shell/shell-live-refresh";
import { SectionAccentScope } from "@/components/shell/section-accent";
import { Sidebar } from "@/components/shell/sidebar";
import { TeamBar } from "@/components/shell/sidebar-presence";
import { CommandPalette } from "@/components/shell/command-palette";
import { ShowcaseBanner } from "@/components/shell/showcase";
import { DailyIntro } from "@/components/shell/daily-intro";
import { ToastProvider } from "@/components/ui/toast";
import { TitleUnread } from "@/components/shell/title-unread";
import { NativeSession } from "@/components/shell/native-session";
import { PullToRefresh } from "@/components/shell/pull-to-refresh";
import { UnreadDmPopups } from "@/components/shell/unread-dm-popups";
import { SECTION_LABELS, type Notification } from "@/lib/types";

/**
 * The phone shell's geometry, published as CSS variables on <html> so any
 * screen can lay itself out against the bars without measuring them:
 *
 * - `--teambar-h`  the team presence strip (TeamBar in sidebar-presence.tsx),
 *                  44px while one is on the page, 0px otherwise (and 0px on a
 *                  phone while the keyboard is open). On a phone it sits inside
 *                  the nav bar and counts toward --navbar-h; on md+ it is a
 *                  sticky bar over the content column, so desktop sticky
 *                  elements pin under it with `top: var(--teambar-h)`.
 * - `--navbar-h`   the top nav bar: 44px row + --teambar-h + 1px hairline +
 *                  the top inset (components/shell/nav-bar.tsx). 0px on md+.
 * - `--switcher-h` the Build/Business section switcher under it, 52px while
 *                  one is on the page and not hidden by a drill-in
 *                  (components/shell/group-switcher.tsx). 0px otherwise.
 * - `--tabbar-h`   the bottom tab bar: 48px row + 1px hairline + the
 *                  home-indicator inset (components/shell/tab-bar.tsx). 0px on
 *                  md+, and 0px while the keyboard is open (`data-kb-open`,
 *                  written by assistant/use-keyboard-inset.ts), when the tab bar
 *                  is hidden.
 * - `--rail-w`     the desktop sidebar rail's current width, following
 *                  collapse/expand as it commits (the rail then animates its
 *                  width over 300ms; anything pinned to it can transition `left`
 *                  with the same duration). 0px on a phone.
 * - `--header-h`   the older name for the phone's top bar (globals.css), still
 *                  read by messages/layout.tsx; kept equal to --navbar-h here.
 *
 * Decided entirely in CSS (media queries and :has() on markup the server
 * already rendered), so every value is right in the first paint and changes
 * with the route without any JS. A plain <style> rendered after the global
 * stylesheet, so it wins over globals.css's own --header-h at equal
 * specificity; it lives here because only the team shell has these bars.
 *
 * scroll-padding keeps anchor jumps and focus scrolling clear of both bars
 * (Next's own scroll-to-top skips fixed elements; see the Link docs).
 */
const SHELL_CSS = `
:root{--teambar-h:0px;--navbar-h:0px;--switcher-h:0px;--tabbar-h:0px;--rail-w:0px;--header-h:var(--navbar-h)}
:root:has([data-team-bar]){--teambar-h:44px}
@media (width < 48rem){
:root{--navbar-h:calc(45px + var(--teambar-h) + env(safe-area-inset-top));--tabbar-h:calc(49px + env(safe-area-inset-bottom));scroll-padding-top:calc(var(--navbar-h) + var(--switcher-h));scroll-padding-bottom:var(--tabbar-h)}
:root:has([data-group-switcher]):not(:has([data-nav-back])){--switcher-h:52px}
:root[data-kb-open]{--tabbar-h:0px;--teambar-h:0px}
}
@media (width >= 48rem){
:root{--rail-w:14rem;scroll-padding-top:var(--teambar-h)}
:root:has(aside[data-rail="collapsed"]){--rail-w:3.5rem}
}`;

export default async function AppLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	// The user id comes from the LOCALLY-verified JWT, so it costs nothing and is
	// available before the profile lookup returns. That lets the notifications
	// query — which only needs the id — start in the same wave as the session
	// fetch instead of waiting a full round-trip behind it.
	const supabase = await createClient();
	const userId = await getUserId(supabase);
	if (!userId) redirect("/login");

	// Rail width, the phone tabs' last-used sections and text size, read
	// server-side so the first paint is already correct — see
	// lib/sidebar-pref.ts and lib/text-size.ts. cookies() is already resolved
	// for this request by the Supabase client above, so this costs nothing.
	const jar = await cookies();
	const sidebarCollapsed = jar.get(SIDEBAR_COOKIE)?.value === "1";
	const lastSections = parseLastSections(jar.get(TAB_LAST_COOKIE)?.value);
	const textSize = parseTextSize(jar.get(TEXT_SIZE_COOKIE)?.value);

	// One wave: the profile lookup, the notifications, and the members map all
	// fly together. getMembersMap is cache()-deduped against the page's own call.
	const [ctx, { data: notifRows }, members] = await Promise.all([
		getSessionContext(),
		selectOrThrow(
			supabase
				.from("notifications")
				.select("*")
				.eq("recipient_id", userId)
				.order("created_at", { ascending: false })
				.limit(30),
			"notifications",
		),
		getMembersMap(supabase),
	]);

	// THE SEAM. Everything below this line — presence, the pulse, the inbox, the
	// sidebar, the command palette — is the teammate shell, and a client account
	// must not reach any of it. One redirect here covers every route in the group
	// rather than a guard per page, and it sits above the second wave so a client
	// never pays for (or is described by) a presence query.
	//
	// The first wave above has already run for them: notifications are their own
	// rows, and getMembersMap is filtered to members (0062). Neither leaks. It is
	// placed here rather than higher because `ctx` is what decides, and ctx
	// arrives with that wave.
	// A client account has its own shell — see app/(client)/layout.tsx. Sending
	// them to /login instead (which is what stood here while the portal was
	// retired) is a redirect LOOP now that clients are real again: the proxy
	// bounces any signed-in visitor off /login back to /, and / lands here.
	// homeFor() is the one place that answers "where does this person start".
	if (isClient(ctx)) redirect(homeFor(ctx));

	// Presence for the always-open sidebar panel + the pulse behind the daily
	// intro's numbers (and the More page's). Both need ctx (access/showcase
	// gating), both are cache()-deduped, and they fly TOGETHER — so the pulse
	// costs no extra round-trip.
	const [presence, pulse, inbox, isFinance] = await Promise.all([
		getPresence(ctx),
		getPulse(ctx),
		// Feeds BOTH the unread-DM popups below and the Messages nav badge, which is
		// derived from it rather than queried separately — see totalUnread. cache()-
		// deduped against any page that also calls getInboxSummary this request.
		getInboxSummary(ctx),
		// Finance is private to fin_members (not admins): one cached read, in
		// this same wave, decides whether the nav item exists at all.
		isFinanceMember(ctx),
	]);
	// Same audience gate as presence, so it's null (and the badge silent) exactly
	// where the panel is absent.
	const unreadMessages = totalUnread(inbox);
	// The always-on team strip: needs Status access (otherwise there's no
	// presence to show) and at least one teammate besides you.
	const teamBar =
		canAccess(ctx, "status") &&
		presence !== null &&
		presence.length > 1 &&
		presence.some((p) => p.id === ctx.userId)
			? presence
			: null;

	// The first open of the day plays the intro — decided HERE, from the
	// cookie, so it covers the app from the first paint (see lib/intro-pref.ts).
	// Never in showcase: a client demo shouldn't open on the team's numbers.
	// Never on a phone either, but that's CSS inside DailyIntro: the server
	// can't know the screen, and guessing from the user agent would be wrong
	// for an iPad or a narrow desktop window.
	const today = todayInIstanbul();
	const showIntro = !ctx.showcase && jar.get(INTRO_COOKIE)?.value !== today;
	// The day's loudest few sections, from the pulse the layout already has.
	const introHighlights = showIntro
		? Object.values(pulse.stats)
				.filter((s) => s !== undefined && s.weight > 0)
				.sort((a, b) => b.weight - a.weight)
				.slice(0, 3)
				.map((s) => ({
					value: s.value,
					label: s.label,
					where: SECTION_LABELS[s.section].replace(/^Kagu /, ""),
				}))
		: [];
	if (showIntro && unreadMessages) {
		introHighlights.push({ value: unreadMessages, label: "unread", where: "Messages" });
	}

	// Minimal, privacy-conscious slice for the popups — sender + preview only,
	// never the group chat (that's the sidebar badge's job, not a popup's).
	const unreadDMs =
		ctx.showcase || !inbox
			? []
			: Object.entries(inbox.direct)
					.filter(([, t]) => t.unread > 0)
					.map(([partnerId, t]) => ({
						partnerId,
						lastBody: t.last.body,
						lastAt: t.last.created_at,
					}));

	return (
		<ToastProvider>
			{/*
        The text-size preference (lib/text-size.ts), first thing in the stream
        so nothing has been painted at the wrong size by the time it lands.
        Only the teammate shell carries it — the setting lives in Account,
        which is a teammate page, so a client's portal has nothing to restore.

        Not `precedence`, which would let React dedupe it by href and keep a
        stale rule after the preference changes. Plain content React updates
        like any other child.
      */}
			<style>{textScaleCss(textSize)}</style>
			{/* The shell's geometry as CSS variables — see SHELL_CSS above. */}
			<style>{SHELL_CSS}</style>
			{showIntro && (
				<DailyIntro
					day={today}
					greeting={istanbulGreeting()}
					firstName={ctx.profile.full_name?.split(" ")[0] ?? ""}
					overdue={pulse.overdue}
					highlights={introHighlights}
				/>
			)}
			{/*
        Skip link — the first tab stop on every page. Without it a keyboard user
        tabs through all six section links, search, the bell, and the account row
        before reaching the content, on EVERY navigation. Invisible until
        focused, so it costs sighted users nothing.
      */}
			<a
				href="#main"
				className="sr-only left-4 top-4 z-50 rounded-md border border-line-strong bg-raised px-3 py-2 text-[calc(13px*var(--text-scale,1))] text-ink focus-visible:not-sr-only focus-visible:fixed"
			>
				Skip to content
			</a>
			<CommandPalette
				sections={[...ctx.sections]}
				writeSections={[...ctx.sections].filter((s) =>
					canWrite(ctx, s),
				)}
				isAdmin={ctx.isAdmin}
				showcase={ctx.showcase}
				finance={isFinance}
			/>
			{/* App-wide live updates: the notification bell and team presence refresh
          the moment a notification lands or someone changes status. Skipped in
          showcase — notifications are hidden and presence is demo-irrelevant.

          Not a bare <LiveRefresh>: the profiles stream also carries the
          last_seen_at heartbeat, which must NOT refresh the shell. See
          shell-live-refresh.tsx.

          The chat tables are watched SEPARATELY, because a refresh must not fire
          for the thread the user is currently reading — that thread patches
          itself in place. See chat-live-refresh.tsx. */}
			{!ctx.showcase && (
				<>
					<ShellLiveRefresh meId={ctx.userId} />
					<ChatLiveRefresh meId={ctx.userId} members={members} />
				</>
			)}
			{!ctx.showcase && (
				<UnreadDmPopups threads={unreadDMs} members={members} />
			)}
			{/* Unread in the tab title — this app lives in a background tab, where the
          sidebar badge can't be seen. */}
			{!ctx.showcase && <TitleUnread count={unreadMessages ?? 0} />}
			<PullToRefresh />
			{/* Native app only (no-op on the web): signed-in signal, push token,
          app-icon badge. Mounted in showcase too — the store reviewer's
          account is a showcase one and must see the push prompt. */}
			<NativeSession
				userId={ctx.userId}
				unread={ctx.showcase ? 0 : (unreadMessages ?? 0)}
			/>
			{/* data-shell marks the team shell for PageHeader (its phone nav-bar
			    slot only exists inside it) and for SHELL_CSS. */}
			<div data-shell="app" className="flex min-h-dvh flex-col md:flex-row">
				<Sidebar
					sections={[...ctx.sections]}
					isAdmin={ctx.isAdmin}
					showcase={ctx.showcase}
					name={ctx.profile.full_name}
					email={ctx.profile.email}
					// Notifications have no demo equivalent (no is_demo column) and carry
					// real titles/actors, so they're hidden entirely while showcasing —
					// a client demo must never surface the team's real activity.
					notifications={
						ctx.showcase
							? []
							: ((notifRows ?? []) as Notification[])
					}
					members={members}
					presence={presence}
					meId={ctx.userId}
					unreadMessages={unreadMessages}
					defaultCollapsed={sidebarCollapsed}
					lastSections={lastSections}
					canStatus={canAccess(ctx, "status")}
					finance={isFinance}
				/>
				{/* On a phone the bars are fixed and translucent, so the column pads
				    for them (and for the side insets in landscape); nothing ever
				    sits under the nav bar, the tab bar or the home indicator. When
				    the tab bar hides for the keyboard, --tabbar-h is 0px and the
				    padding goes with it. Desktop is untouched. */}
				<main
					id="main"
					tabIndex={-1}
					className="min-w-0 flex-1 focus:outline-none max-md:pb-[var(--tabbar-h)] max-md:pl-[env(safe-area-inset-left)] max-md:pr-[env(safe-area-inset-right)] max-md:pt-[calc(var(--navbar-h)+var(--switcher-h))]"
				>
					{/* Desktop's copy of the team strip, pinned over the content
					    column; the phone's lives in the nav bar. */}
					{teamBar && (
						<TeamBar
							people={teamBar}
							meId={ctx.userId}
							className="sticky top-0 z-20 border-b border-line bg-bg/80 px-4 backdrop-blur-xl backdrop-saturate-150 max-md:hidden md:px-6"
						/>
					)}
					{ctx.showcase && (
						<ShowcaseBanner locked={isReviewAccount(ctx.profile.email)} />
					)}
					{/* Carries the section's colour to everything on the page —
					    see components/shell/section-accent.tsx. One 16px phone gutter on
					    every side under the bars; desktop keeps px-8 py-10. */}
					<SectionAccentScope
						className="mx-auto w-full max-w-6xl px-4 pb-6 pt-4 md:px-8 md:py-10"
						bleedClassName="w-full"
					>
						{children}
					</SectionAccentScope>
				</main>
			</div>
		</ToastProvider>
	);
}
