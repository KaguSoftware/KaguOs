"use client";

import { usePathname, useRouter } from "next/navigation";
import { TabStrip } from "@/components/ui/tab-strip";

type Key = "/assistant" | "/assistant/chats" | "/assistant/approvals" | "/assistant/urgent";

export function AssistantTabs({ pending, isOwner }: { pending: number | null; isOwner: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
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
  return <TabStrip tabs={tabs} active={active} onSelect={(k) => router.push(k)} ariaLabel="Assistant" className="mb-6" />;
}
