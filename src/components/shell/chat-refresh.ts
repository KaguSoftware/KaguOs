import { GROUP_THREAD } from "@/lib/messages-shared";
import type { ChangePayload } from "@/lib/use-realtime-refresh";

/**
 * Is this chat event worth a server refresh of the shell? Only if it can move
 * something the shell drew: my unread count, or "seen by" in the group thread.
 */
export function shouldRefreshForChat(
  payload: Pick<ChangePayload, "table" | "new" | "old">,
  {
    open,
    meId,
    looking,
  }: {
    /** The thread in the URL: a member id, GROUP_THREAD, or "" for none. */
    open: string;
    meId: string;
    /** Is this tab visible and focused? */
    looking: boolean;
  }
): boolean {
  const row = (payload.new ?? payload.old) as
    | {
        sender_id?: string | null;
        recipient_id?: string | null;
        user_id?: string | null;
      }
    | undefined;
  if (!row) return true;

  // Group read markers. A teammate's is only drawn inside the group thread;
  // anywhere else only my own moves anything. In the group thread, my own is the
  // mark that thread just wrote, and that action already refreshed. Unless nobody
  // is looking here: then I read the chat on another device, and the count this
  // tab showed while hidden has to clear.
  if (payload.table === "message_reads") {
    const mine = row.user_id === meId;
    return open === GROUP_THREAD ? !mine || !looking : mine;
  }

  if (!open) return true;

  // Group rows carry a null recipient; a DM row belongs to the open thread when
  // it runs in either direction between me and that person.
  const inOpenThread =
    open === GROUP_THREAD
      ? row.recipient_id === null
      : (row.sender_id === open && row.recipient_id === meId) ||
        (row.sender_id === meId && row.recipient_id === open);
  if (!inOpenThread) return true;

  // The open thread patches itself in place. But while nobody is looking its
  // read mark is held, so someone else's line is unread and the badge must say so.
  return !looking && row.sender_id !== meId;
}
