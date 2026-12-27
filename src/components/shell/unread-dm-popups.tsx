"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useToast } from "@/components/ui/toast";
import type { MembersMap } from "@/lib/types";

export type UnreadDmThread = {
  partnerId: string;
  lastBody: string;
  lastAt: string;
};

/**
 * A small toast per unread direct message, re-shown on the layout's
 * incidental refreshes (LiveRefresh's router.refresh() on any `messages`
 * change) until the thread is opened and marked read.
 *
 * Dedup is keyed on `lastAt`: a partner already popped for their newest
 * unread line doesn't pop again on the next 150ms-debounced refresh of the
 * SAME data — only a genuinely newer message (a later `lastAt`) re-arms it.
 * The moment a thread is opened, `markThreadRead` drops its unread count to
 * 0 and the layout stops sending it here at all, which clears the entry
 * below and lets a future new message from that person pop fresh again.
 *
 * On a phone these are the toast system's top banners (see ui/toast.tsx): the
 * whole banner opens the thread, a swipe up or sideways dismisses it, and the
 * preview is clamped to two lines.
 */
export function UnreadDmPopups({
  threads,
  members,
}: {
  threads: UnreadDmThread[];
  members: MembersMap;
}) {
  const { toast } = useToast();
  const pathname = usePathname();
  const shown = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    for (const t of threads) {
      if (shown.current.get(t.partnerId) === t.lastAt) continue;
      shown.current.set(t.partnerId, t.lastAt);
      // Their chat is already on screen, so the line is too.
      if (pathname === `/messages/${t.partnerId}`) continue;
      toast({
        tone: "info",
        // An image-only line has an empty body, which popped as "Sara: ".
        message: `${members[t.partnerId]?.name ?? "Someone"}: ${t.lastBody.trim() || "New message"}`,
        href: `/messages/${t.partnerId}`,
        // A preview, not the message: two lines on a phone, where the banner
        // sits over the top of the screen. Tapping it opens the thread.
        clamp: true,
      });
    }
    for (const id of [...shown.current.keys()]) {
      if (!threads.some((t) => t.partnerId === id)) shown.current.delete(id);
    }
  }, [threads, members, toast, pathname]);

  return null;
}
