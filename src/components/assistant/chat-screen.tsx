"use client";

import type { BrainView } from "@/lib/assistant/server";
import type { AssistantUIMessage } from "@/lib/assistant/translate";
import { AssistantChat } from "./chat";
import { useResolved } from "./use-resolved";

/**
 * The chat, drawn before the Mac has answered: the box is there to type in
 * straight away; the live-talk button, an "offline" note and a reopened chat's
 * messages come in when they do.
 */
export function AssistantChatScreen({
  view,
  history,
  conversationId,
}: {
  view: Promise<BrainView>;
  /** The reopened chat's messages, or null when it isn't this user's or is gone. */
  history: Promise<AssistantUIMessage[] | null>;
  conversationId: string | null;
}) {
  const brain = useResolved(view)?.value;
  const saved = useResolved(history);
  return (
    <AssistantChat
      openConversation={conversationId}
      history={conversationId ? saved : null}
      isOwner={brain?.isOwner ?? false}
      offline={brain?.offline ?? null}
      ready={brain !== undefined}
    />
  );
}
