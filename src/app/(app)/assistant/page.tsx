import { z } from "zod";
import { AssistantChat } from "@/components/assistant/chat";
import { requireAssistantPage } from "@/lib/assistant/access";
import { getBrainState } from "@/lib/assistant/server";
import { conversationMessages, type AssistantUIMessage } from "@/lib/assistant/translate";

export const dynamic = "force-dynamic";

/** ?c=<conversation id> reopens a conversation, so a reload on the phone keeps the thread. */
export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requireAssistantPage();
  const [{ c }, state] = await Promise.all([searchParams, getBrainState()]);

  let initialMessages: AssistantUIMessage[] = [];
  const conversationId = z.uuid().safeParse(c);
  if (state.online && conversationId.success) {
    try {
      initialMessages = conversationMessages(await state.brain.conversation(conversationId.data));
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
