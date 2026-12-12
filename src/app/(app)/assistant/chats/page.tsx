import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { requireAssistantPage } from "@/lib/assistant/access";
import type { ConversationSummary } from "@/lib/assistant/brain-api";
import { getBrainState } from "@/lib/assistant/server";
import { formatRelative } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * My past chats with the assistant, newest first, so I can go back to any of them. Tapping one reopens it in
 * the Chat tab (?c=<id>) and the next message continues it. The voice chat is the one push-to-talk and live talk
 * are continuing right now. Each user only ever sees their own chats; the brain enforces that.
 */
export default async function ChatsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAssistantPage();
  const [{ q }, state] = await Promise.all([searchParams, getBrainState()]);
  if (!state.online) return <p className="text-[13px] text-amber">{state.message}</p>;
  const query = typeof q === "string" ? q.trim().slice(0, 200) : "";

  let chats: ConversationSummary[];
  try {
    chats = await state.brain.conversations(query || undefined);
  } catch {
    return <p className="text-[13px] text-amber">Couldn&rsquo;t load your chats. Try again.</p>;
  }

  return (
    <div className="space-y-4">
      {/* "New chat" is in the page header (AssistantHeader): a "+" in the phone nav bar. */}
      <form action="/assistant/chats" method="get" role="search" className="min-w-0">
        <label htmlFor="chat-search" className="sr-only">
          Search your chats
        </label>
        <Input id="chat-search" name="q" type="search" defaultValue={query} placeholder="Search what you asked or what it answered" />
      </form>

      {chats.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title={query ? "No chats match that" : "No chats yet"}
          hint={query ? "Try another word, or clear the search." : "Everything you ask the assistant, typed or by voice, shows up here."}
        />
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {chats.map((chat) => (
            <li key={chat.conversationId}>
              <Link href={`/assistant?c=${chat.conversationId}`} className="pressable block min-w-0 px-4 py-3 hover:bg-raised focus-visible:bg-raised">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 text-[15px] font-medium text-ink max-md:line-clamp-2 md:truncate">{chat.title}</span>
                  {chat.voice && <Badge tone="info">Voice</Badge>}
                  <span className="shrink-0 text-[12px] text-muted max-md:hidden">{formatRelative(chat.lastAt)}</span>
                </div>
                <p className="mt-0.5 text-[13px] text-muted max-md:line-clamp-2 md:truncate">
                  {/* On a phone the time moves down here, so the first line is only the title. */}
                  <span className="md:hidden">{formatRelative(chat.lastAt)} · </span>
                  {chat.turns > 1 ? `${chat.turns} messages · last: ${chat.lastRequest}` : "1 message"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
