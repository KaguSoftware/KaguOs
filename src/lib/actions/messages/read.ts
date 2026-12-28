"use server";

import { refresh } from "next/cache";
import { canAccess, getSessionContext } from "@/lib/data/session";
import { getGroupThread, getThread } from "@/lib/data/messages";
import { fail, type ActionResult } from "@/lib/action-result";
import type { Message, MessageReplyRef, MessageTaskRef } from "@/lib/types";

export type OlderResult = ActionResult & {
  messages?: Message[];
  hasOlder?: boolean;
};

export type MessageRefsResult = ActionResult & {
  reply?: MessageReplyRef | null;
  task?: MessageTaskRef | null;
};

/**
 * Hydrate the preview cards for ONE message's refs — the realtime INSERT
 * payload carries bare ids, and the receiving client has to turn them into a
 * quote card and a task card without a full refetch. Reads under the caller's
 * own RLS, so it can't show anyone a line or a task they couldn't read anyway.
 * A read, not a mutation, but a client component can only reach the server
 * through an action (same note as loadOlderMessages).
 */
export async function getMessageRefs(
  replyToId: string | null,
  taskId: string | null
): Promise<MessageRefsResult> {
  const ctx = await getSessionContext();
  if (ctx.showcase) return fail("Not available in showcase.");
  if (!canAccess(ctx, "chat"))
    return fail("You don't have access to chat.");

  const [original, originalImage, task] = await Promise.all([
    replyToId
      ? ctx.supabase
          .from("messages")
          .select("id, sender_id, body")
          .eq("id", replyToId)
          .maybeSingle()
      : Promise.resolve(null),
    replyToId
      ? ctx.supabase
          .from("message_images")
          .select("id", { count: "exact", head: true })
          .eq("message_id", replyToId)
      : Promise.resolve(null),
    taskId
      ? ctx.supabase
          .from("debug_tasks")
          .select("id, title, state, priority, kind")
          .eq("id", taskId)
          .maybeSingle()
      : Promise.resolve(null),
  ]);

  return {
    ok: true,
    message: "Loaded.",
    reply: original?.data
      ? { ...original.data, has_image: (originalImage?.count ?? 0) > 0 }
      : null,
    task: (task?.data as MessageTaskRef | undefined) ?? null,
  };
}

/**
 * One page of a thread. `before` is the oldest `created_at` the client already
 * holds; without it this is the newest page, which is how a thread catches up
 * on lines it missed while its socket was down. A read, not a mutation, but it
 * lives here because a client component can only reach the server through an
 * action.
 */
export async function loadOlderMessages(
  otherId: string | null,
  before?: string
): Promise<OlderResult> {
  const ctx = await getSessionContext();
  // Chat is closed in showcase entirely — same answer the loaders give.
  if (ctx.showcase) return fail("Not available in showcase.");
  if (!canAccess(ctx, "chat"))
    return fail("You don't have access to chat.");

  const page = otherId
    ? await getThread(ctx, otherId, before)
    : await getGroupThread(ctx, before);
  return {
    ok: true,
    message: "Loaded.",
    messages: page.messages,
    hasOlder: page.hasOlder,
  };
}

/**
 * Mark a thread read. `otherId` null = the group chat (moves my last-read
 * marker); otherwise clears read_at on their unread messages to me.
 * Revalidates the layout so the sidebar badge drops without a full reload.
 *
 * Gated on chat access, not write access: what I have read is my own state, so
 * a view-only member marks it too (0053's rule).
 */
export async function markThreadRead(
  otherId: string | null
): Promise<ActionResult> {
  const ctx = await getSessionContext();
  // canAccess already refuses a client account.
  if (ctx.showcase) return fail("Not available in showcase.");
  if (!canAccess(ctx, "chat"))
    return fail("You don't have access to chat.");

  if (otherId) {
    const { data, error } = await ctx.supabase
      .from("messages")
      .update({ read_at: new Date().toISOString() })
      .eq("sender_id", otherId)
      .eq("recipient_id", ctx.userId)
      .is("read_at", null)
      .select("id");
    if (error) return fail(error);
    // Nothing was unread → the badge can't change → don't flush the router
    // cache for a no-op (this action revalidates the whole LAYOUT, which is
    // the expensive part — it must only run when it buys something).
    if (!data || data.length === 0) return { ok: true, message: "Read." };
  } else {
    // Same no-op guard the DM branch has: if my marker is already at or past
    // the newest group line, nothing can change and the layout revalidation
    // below would flush the whole router cache for nothing. Without this, every
    // arriving group line cost a full app-wide re-render even when the marker
    // did not move.
    const [marker, newest] = await Promise.all([
      ctx.supabase
        .from("message_reads")
        .select("read_at")
        .eq("user_id", ctx.userId)
        .maybeSingle(),
      ctx.supabase
        .from("messages")
        .select("created_at")
        .is("recipient_id", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const readAt = marker.data?.read_at ?? null;
    const newestAt = newest.data?.created_at ?? null;
    if (!marker.error && !newest.error && readAt && newestAt && readAt >= newestAt)
      return { ok: true, message: "Read." };

    // Move the marker, and insert only when there is none yet. Not a plain
    // upsert: that runs the insert policy even for an existing row, and 0053
    // gives inserts to people with write access only, so a view-only member's
    // marker would never move.
    const read_at = new Date().toISOString();
    const moved = await ctx.supabase
      .from("message_reads")
      .update({ read_at })
      .eq("user_id", ctx.userId)
      .select("user_id");
    if (moved.error) return fail(moved.error.message);
    if (moved.data.length === 0) {
      const { error } = await ctx.supabase
        .from("message_reads")
        .insert({ user_id: ctx.userId, read_at });
      // 23505: another tab made the row first, which is the outcome wanted.
      if (error && error.code !== "23505")
        return fail(error);
    }
  }

  // Was revalidatePath("/", "layout"), which the docs say "will purge the Client
  // Cache" — so every section the user had visited went cold again each time
  // they opened a thread, and this fires per inbound line. refresh() re-renders
  // the current tree, layout included, so the badge still drops.
  refresh();
  return { ok: true, message: "Read." };
}
