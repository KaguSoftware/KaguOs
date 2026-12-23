import { z } from "zod";
import { AssistantChatScreen } from "@/components/assistant/chat-screen";
import { requireAssistantPage } from "@/lib/assistant/access";
import { getBrainView, loadConversation } from "@/lib/assistant/server";

export const dynamic = "force-dynamic";

/**
 * ?c=<conversation id> reopens a conversation, so a reload on the phone keeps the thread.
 * Neither the Mac's status nor the old messages are awaited: the screen opens first and they stream in.
 */
export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requireAssistantPage();
  const { c } = await searchParams;
  const parsed = z.uuid().safeParse(c);
  const conversationId = parsed.success ? parsed.data : null;

  return (
    <AssistantChatScreen
      key={conversationId ?? "new"}
      conversationId={conversationId}
      history={conversationId ? loadConversation(conversationId) : Promise.resolve(null)}
      view={getBrainView()}
    />
  );
}
