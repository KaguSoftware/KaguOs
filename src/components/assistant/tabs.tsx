"use client";

import { Plus } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { TabStrip } from "@/components/ui/tab-strip";
import { usePendingPush } from "@/components/shell/route-progress";
import { assistantSocket } from "@/lib/assistant/socket";
import type { BrainView } from "@/lib/assistant/server";
import { useResolved } from "./use-resolved";

type Key = "/assistant" | "/assistant/chats" | "/assistant/approvals" | "/assistant/urgent";

/**
 * The one PageHeader of every assistant screen (the layout renders it, the pages
 * don't, so the phone nav bar never gets two). "New chat" belongs to History, so on
 * a phone it is a "+" in the nav bar there. Phone only: desktop keeps its plain
 * button beside the History search (chats/page.tsx).
 */
export function AssistantHeader() {
  const pathname = usePathname();
  return (
    <PageHeader
      title="Assistant"
      actions={
        pathname.startsWith("/assistant/chats") ? (
          <span className="contents md:hidden">
            <NavAction href="/assistant" label="New chat" icon={<Plus />} />
          </span>
        ) : undefined
      }
    />
  );
}

/**
 * Whether the Mac said last time that this is Majed's browser, so the Approvals
 * tab is there from the start and nothing moves when the Mac answers. Only for
 * drawing: the brain decides who can see or decide on a draft.
 */
const OWNER_HINT = "assistant-owner";
const ownerHint = () => {
  try {
    return localStorage.getItem(OWNER_HINT) === "1";
  } catch {
    return false;
  }
};
const noChanges = () => () => {};

export function AssistantTabs({ view }: { view: Promise<BrainView> }) {
  const known = useResolved(view)?.value;
  const hinted = useSyncExternalStore(noChanges, ownerHint, () => false);
  // Offline says nothing about who this is, so the hint stands.
  const isOwner = known && !known.offline ? known.isOwner : hinted;
  useEffect(() => {
    if (!known || known.offline) return;
    try {
      localStorage.setItem(OWNER_HINT, known.isOwner ? "1" : "0");
    } catch {
      /* private mode: the tab comes in a moment later */
    }
  }, [known]);
  // The open socket hears about a draft the moment it is written or decided.
  const live = useSyncExternalStore(assistantSocket.subscribe, () => assistantSocket.pendingDrafts, () => null);
  const pending = live ?? known?.pendingDrafts ?? null;
  const pathname = usePathname();
  const push = usePendingPush();
  const active: Key = pathname.startsWith("/assistant/chats")
    ? "/assistant/chats"
    : pathname.startsWith("/assistant/approvals")
    ? "/assistant/approvals"
    : pathname.startsWith("/assistant/urgent")
      ? "/assistant/urgent"
      : "/assistant";
  const tabs = [
    { key: "/assistant" as const, label: "Chat" },
    { key: "/assistant/chats" as const, label: "History" },
    ...(isOwner ? [{ key: "/assistant/approvals" as const, label: pending ? `Approvals (${pending})` : "Approvals" }] : []),
    { key: "/assistant/urgent" as const, label: "Urgent" },
  ];
  return <TabStrip tabs={tabs} active={active} onSelect={(k) => push(k)} ariaLabel="Assistant" className="mb-6" />;
}
