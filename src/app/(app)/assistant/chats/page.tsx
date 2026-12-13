import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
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
  if (!state.online) return <p className="text-[calc(13px*var(--text-scale,1))] text-amber">{state.message}</p>;
  const query = typeof q === "string" ? q.trim().slice(0, 200) : "";

  let chats: ConversationSummary[];
  try {
    chats = await state.brain.conversations(query || undefined);
  } catch {
    return <p className="text-[calc(13px*var(--text-scale,1))] text-amber">Couldn&rsquo;t load your chats. Try again.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form action="/assistant/chats" method="get" role="search" className="min-w-0 flex-1">
          <label htmlFor="chat-search" className="sr-only">
            Search your chats
          </label>
          <Input id="chat-search" name="q" type="search" defaultValue={query} placeholder="Search what you asked or what it answered" />
        </form>
        {/* Desktop only: on a phone "New chat" is the nav bar's "+" (AssistantHeader). */}
        <LinkButton href="/assistant" className="max-md:hidden">New chat</LinkButton>
      </div>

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
                  <span className="min-w-0 flex-1 text-[calc(15px*var(--text-scale,1))] font-medium text-ink max-md:line-clamp-2 md:truncate">{chat.title}</span>
                  {chat.voice && <Badge tone="info">Voice</Badge>}
                  <span className="shrink-0 text-[calc(12px*var(--text-scale,1))] text-muted max-md:hidden">{formatRelative(chat.lastAt)}</span>
                </div>
                <p className="mt-0.5 text-[calc(13px*var(--text-scale,1))] text-muted max-md:line-clamp-2 md:truncate">
                  {/* On a phone the time moves down here, so the first line is only the title. */}
                  <span className="md:hidden">{formatRelative(chat.lastAt)} · </span>
                  {chat.turns > 1 ? `${chat.turns} messages · last: ${chat.lastRequest}` : "1 message"}
                </p>
                <LinkPending />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
