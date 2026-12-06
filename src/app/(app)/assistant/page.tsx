import { z } from "zod";
import { AssistantChat } from "@/components/assistant/chat";
import { requireAssistantPage } from "@/lib/assistant/access";
import { getBrainState } from "@/lib/assistant/server";
import type { AssistantUIMessage } from "@/lib/assistant/translate";

export const dynamic = "force-dynamic";

/** ?c=<conversation id> reopens a conversation, so a reload on the phone keeps the thread. */
export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requireAssistantPage();
  const [{ c }, state] = await Promise.all([searchParams, getBrainState()]);

  let initialMessages: AssistantUIMessage[] = [];
  const conversationId = z.uuid().safeParse(c);
  if (state.online && conversationId.success) {
    try {
      const conversation = await state.brain.conversation(conversationId.data);
      initialMessages = conversation.turns.flatMap((t): AssistantUIMessage[] => [
        { id: `${t.turnId}-q`, role: "user", parts: [{ type: "text", text: t.request }] },
        {
          id: t.turnId,
          role: "assistant",
          parts: [{ type: "text", text: t.answer }],
          metadata: { conversationId: conversation.conversationId, turnId: t.turnId, model: t.model, stopReason: t.stopReason },
        },
      ]);
    } catch {
      // Not this user's conversation, or gone: start fresh.
    }
  }

  return (
    <AssistantChat
      key={conversationId.success ? conversationId.data : "new"}
      initialMessages={initialMessages}
      isOwner={state.online && state.status.role === "owner"}
      offline={state.online ? null : state.message}
    />
  );
}
