import { Plus } from "lucide-react";
import { NavAction } from "@/components/shell/page-header";
import {
  BadgeSkeleton,
  ListGroupSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  TabStripSkeleton,
  skeletonWidth,
} from "@/components/ui/skeletons";
import type { RouteShape } from "@/components/skeletons/types";

/*
 * Loading shapes for /assistant and everything under it.
 *
 * assistant/layout.tsx draws the header ("Assistant") and the tab strip
 * itself, so there are two uses of each screen here:
 * - the PANES (AssistantChatPane …): what the loading.tsx files inside
 *   app/(app)/assistant render, below the layout's own header and tabs, which
 *   stay on screen (and already show the destination tab) while a move between
 *   the tabs loads;
 * - the registry shapes at the bottom: header + tabs + pane, drawn by
 *   RouteSkeleton when the Assistant is opened from another section and the
 *   app-wide boundary replaces the layout too.
 *
 * Hook-free on purpose: the panes are rendered straight from server
 * loading.tsx files. Each mirrors its page (named beside it); keep them in
 * step when the page's structure changes.
 */

const T13 = "text-[calc(13px*var(--text-scale,1))]";
const T15 = "text-[calc(15px*var(--text-scale,1))]";
const T18 = "text-[calc(18px*var(--text-scale,1))]";

/** A pane on its own: busy, announced once, nothing for assistive tech to read inside. */
function Pane({ children }: { children: React.ReactNode }) {
  return (
    <div aria-busy="true">
      <span role="status" className="sr-only">
        Loading
      </span>
      {children}
    </div>
  );
}

/**
 * app/(app)/assistant/page.tsx → components/assistant/chat.tsx, a new chat:
 * the same min-height column, the two centred lines of its empty state, and
 * the sticky composer with its exact padding (the foot sits on the tab bar on
 * a phone), so the box under the thumb is where it will be.
 *
 * The "Talk live" row is the owner's (LiveTalkButton); it sits above the box,
 * so for anyone else it simply goes and nothing below it moves.
 */
function ChatBody() {
  return (
    <div aria-hidden className="flex min-h-[calc(100dvh-16rem)] flex-col pb-[var(--kb,0px)]">
      <div className="flex-1">
        <div className="flex flex-col items-center py-10">
          <SkeletonLine className={`max-w-full ${T15}`} width="w-72" />
          <SkeletonLine className={`mt-1 max-w-full ${T13}`} width="w-64" />
        </div>
      </div>
      <div className="sticky bottom-[calc(var(--kb,0px)+var(--tabbar-h,0px))] z-[16] mt-6 border-t border-line bg-bg pb-[max(0.75rem,calc(var(--kb-safe,env(safe-area-inset-bottom))-var(--tabbar-h,0px)))] pt-3">
        <div className="mb-2 flex items-center touch:min-h-11">
          <SkeletonBlock className="h-7 w-24 touch:h-9" />
        </div>
        <div className="flex items-end gap-2">
          {/* The one-row textarea: py-2.5, a 16px line and its border. */}
          <span className="block min-h-11 min-w-0 flex-1 animate-pulse rounded-lg border border-line bg-raised px-3 py-2.5 text-[calc(16px*var(--text-scale,1))]">
            <span className="block h-[1lh]" />
          </span>
          <SkeletonBlock className="size-11 shrink-0" />
        </div>
      </div>
    </div>
  );
}

/**
 * app/(app)/assistant/chats/page.tsx: the search box (with "New chat" beside
 * it on desktop), then the bordered list of chats: a 15px title over a 13px
 * line, the time at the trailing edge on desktop.
 */
function ChatsBody() {
  return (
    <div aria-hidden className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SkeletonBlock className="h-9 min-w-0 flex-1 border border-line touch:h-11" />
        <SkeletonBlock className="h-9 w-24 touch:h-11 max-md:hidden" />
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {Array.from({ length: 7 }, (_, i) => (
          <li key={i} className="px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <SkeletonLine className={`min-w-0 flex-1 ${T15}`} width={skeletonWidth(i)} />
              <SkeletonLine className="shrink-0 text-[calc(12px*var(--text-scale,1))] max-md:hidden" width="w-12" />
            </div>
            <SkeletonLine className={`mt-0.5 ${T13}`} width="w-56" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * app/(app)/assistant/approvals/page.tsx: "Waiting for you" and one pending
 * DraftCard (title and meta, its state pill, the preview, Approve / Edit /
 * Cancel and the expiry). "Recently decided" only shows when there are
 * decided drafts, so it isn't drawn.
 */
function ApprovalsBody() {
  return (
    <div className="space-y-8">
      <section aria-hidden>
        <h2 className={`mb-3 font-semibold text-ink ${T18}`}>Waiting for you</h2>
        <div className="min-w-0 rounded-lg border border-line bg-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <SkeletonLine className={T15} width="w-48" />
              <SkeletonLine className="mt-0.5 text-xs" width="w-40" />
            </div>
            <BadgeSkeleton width="w-14" />
          </div>
          <div className={`mt-3 ${T15}`}>
            <SkeletonLine width="w-full" />
            <SkeletonLine width="w-2/3" />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SkeletonBlock className="h-7 w-20 touch:h-9" />
            <SkeletonBlock className="h-7 w-12 touch:h-9" />
            <SkeletonBlock className="h-7 w-16 touch:h-9" />
            <SkeletonLine className="ms-auto text-xs" width="w-24" />
          </div>
        </div>
      </section>
    </div>
  );
}

/** A dense desktop list (urgent-lists.tsx): px-3 py-2.5 rows, 15px over 12px. */
function UrgentRows({ rows }: { rows: number }) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface max-md:hidden">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="px-3 py-2.5">
          <SkeletonLine className={T15} width={skeletonWidth(i)} />
          <SkeletonLine className="text-xs" width="w-32" />
        </li>
      ))}
    </ul>
  );
}

/**
 * app/(app)/assistant/urgent/page.tsx. Both sections, and both headings, are
 * different for the owner (what he marked, the pushes he got) and for anyone
 * else (a form to send one, the ones they sent), so the headings are bars and
 * each section is drawn as a list: an iOS group on a phone, dense rows on
 * desktop, as both lists render.
 */
function UrgentBody() {
  return (
    <div aria-hidden className="space-y-8">
      {[3, 4].map((rows, i) => (
        <section key={i}>
          <SkeletonLine className={`mb-3 ${T18}`} width={i ? "w-36" : "w-32"} />
          <ListGroupSkeleton rows={rows} subtitle className="md:hidden" />
          <UrgentRows rows={rows} />
        </section>
      ))}
    </div>
  );
}

export function AssistantChatPane() {
  return (
    <Pane>
      <ChatBody />
    </Pane>
  );
}

export function AssistantChatsPane() {
  return (
    <Pane>
      <ChatsBody />
    </Pane>
  );
}

export function AssistantApprovalsPane() {
  return (
    <Pane>
      <ApprovalsBody />
    </Pane>
  );
}

export function AssistantUrgentPane() {
  return (
    <Pane>
      <UrgentBody />
    </Pane>
  );
}

/**
 * The layout around a pane (assistant/layout.tsx): the max-w-3xl column,
 * AssistantHeader (title only; on History a phone's nav bar also carries the
 * "+" for a new chat) and AssistantTabs. "Approvals" is a tab only the owner
 * has, so it is drawn only on its own screen, where it is the selected one.
 */
function AssistantFrame({ tab, children }: { tab: "chat" | "chats" | "approvals" | "urgent"; children: React.ReactNode }) {
  const tabs = tab === "approvals" ? ["Chat", "History", "Approvals", "Urgent"] : ["Chat", "History", "Urgent"];
  const active = { chat: 0, chats: 1, approvals: 2, urgent: tabs.length - 1 }[tab];
  return (
    <ScreenSkeleton
      title="Assistant"
      className="mx-auto w-full max-w-3xl"
      actions={
        tab === "chats" ? (
          <span className="contents md:hidden">
            <NavAction href="/assistant" label="New chat" icon={<Plus />} />
          </span>
        ) : undefined
      }
    >
      <TabStripSkeleton tabs={tabs} active={active} className="mb-6" />
      {children}
    </ScreenSkeleton>
  );
}

const under = (prefix: string) => (pathname: string) =>
  pathname === prefix || pathname.startsWith(prefix + "/");

export const assistantRoutes: RouteShape[] = [
  {
    match: under("/assistant/chats"),
    render: () => (
      <AssistantFrame tab="chats">
        <ChatsBody />
      </AssistantFrame>
    ),
  },
  {
    match: under("/assistant/approvals"),
    render: () => (
      <AssistantFrame tab="approvals">
        <ApprovalsBody />
      </AssistantFrame>
    ),
  },
  {
    match: under("/assistant/urgent"),
    render: () => (
      <AssistantFrame tab="urgent">
        <UrgentBody />
      </AssistantFrame>
    ),
  },
  {
    match: under("/assistant"),
    render: () => (
      <AssistantFrame tab="chat">
        <ChatBody />
      </AssistantFrame>
    ),
  },
];
