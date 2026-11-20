import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SIDEBAR_COOKIE } from "@/lib/sidebar-pref";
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
import { selectOrThrow } from "@/lib/data/query";
import { ChatLiveRefresh } from "@/components/shell/chat-live-refresh";
import { ShellLiveRefresh } from "@/components/shell/shell-live-refresh";
import { SectionAccentScope } from "@/components/shell/section-accent";
import { Sidebar } from "@/components/shell/sidebar";
import { CommandPalette } from "@/components/shell/command-palette";
import { ShowcaseBanner } from "@/components/shell/showcase";
import { DailyIntro } from "@/components/shell/daily-intro";
import { ToastProvider } from "@/components/ui/toast";
import { TitleUnread } from "@/components/shell/title-unread";
import { NativeSession } from "@/components/shell/native-session";
import { UnreadDmPopups } from "@/components/shell/unread-dm-popups";
import { SECTION_LABELS, type Notification } from "@/lib/types";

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

	// Rail width and text size, read server-side so the first paint is already
	// correct — see lib/sidebar-pref.ts and lib/text-size.ts. cookies() is
	// already resolved for this request by the Supabase client above, so this
	// costs nothing.
	const jar = await cookies();
	const sidebarCollapsed = jar.get(SIDEBAR_COOKIE)?.value === "1";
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

	// Presence for the always-open sidebar panel + the mobile menu's live tile
	// counts. Both need ctx (access/showcase gating), both are cache()-deduped,
	// and they fly TOGETHER — so the pulse costs no extra round-trip.
	const [presence, pulse, inbox] = await Promise.all([
		getPresence(ctx),
		getPulse(ctx),
		// Feeds BOTH the unread-DM popups below and the Messages nav badge, which is
		// derived from it rather than queried separately — see totalUnread. cache()-
		// deduped against any page that also calls getInboxSummary this request.
		getInboxSummary(ctx),
	]);
	// Same audience gate as presence, so it's null (and the badge silent) exactly
	// where the panel is absent.
	const unreadMessages = totalUnread(inbox);

	// The first open of the day plays the intro — decided HERE, from the
	// cookie, so it covers the app from the first paint (see lib/intro-pref.ts).
	// Never in showcase: a client demo shouldn't open on the team's numbers.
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
			{/* Native app only (no-op on the web): signed-in signal, push token,
          app-icon badge. Mounted in showcase too — the store reviewer's
          account is a showcase one and must see the push prompt. */}
			<NativeSession
				userId={ctx.userId}
				unread={ctx.showcase ? 0 : (unreadMessages ?? 0)}
			/>
			<div className="flex min-h-dvh flex-col md:flex-row">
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
					pulse={pulse}
					meId={ctx.userId}
					unreadMessages={unreadMessages}
					defaultCollapsed={sidebarCollapsed}
					canStatus={canAccess(ctx, "status")}
				/>
				<main
					id="main"
					tabIndex={-1}
					className="min-w-0 flex-1 focus:outline-none"
				>
					{ctx.showcase && (
						<ShowcaseBanner locked={isReviewAccount(ctx.profile.email)} />
					)}
					{/* Carries the section's colour to everything on the page —
					    see components/shell/section-accent.tsx. */}
					<SectionAccentScope
						className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-10"
						bleedClassName="w-full"
					>
						{children}
					</SectionAccentScope>
				</main>
			</div>
		</ToastProvider>
	);
}
