"use client";

import { Plus } from "lucide-react";
import { usePathname } from "next/navigation";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { TabStrip } from "@/components/ui/tab-strip";
import { usePendingPush } from "@/components/shell/route-progress";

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

export function AssistantTabs({ pending, isOwner }: { pending: number | null; isOwner: boolean }) {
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
