"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import {
  blockIfReadOnly,
  canAccess,
  getSessionContext,
  type SessionContext,
} from "@/lib/data/session";
import { notifyUser } from "@/lib/actions/notify";
import { sendPush } from "@/lib/push";
import { createServiceClient } from "@/lib/supabase/service";
import { getGroupAudience } from "@/lib/data/messages";
import {
  GROUP_LABEL,
  GROUP_THREAD,
  isChatImagePath,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGES_PER_MESSAGE,
  MAX_MESSAGE_LEN,
} from "@/lib/messages-shared";
import { fail, type ActionResult } from "@/lib/action-result";
import type {
  Message,
  MessageImage,
  MessageReplyRef,
  MessageTaskRef,
} from "@/lib/types";
import { UUID } from "@/lib/actions/messages/uuid";

export type SendResult = ActionResult & {
  row?: Message;
  /** Sent, but something secondary didn't land — surfaced as a toast, not a fail. */
  warning?: string;
};

/**
 * How long a conversation must be quiet before a direct message rings the bell
 * again. See the anti-noise contract in `sendMessage`.
 */
const QUIET_WINDOW_MS = 5 * 60 * 1000;

/**
 * Who has blocked `userId`. Service-role because RLS (0089) lets a user read
 * only the blocks THEY made — "who blocked me" is deliberately not readable from
 * the browser, but the server needs it to keep a blocker's phone quiet. Fails
 * open to "nobody": a dropped lookup must not swallow a whole fan-out, and the
 * database still enforces the DM half of a block on its own.
 */
async function blockersOf(userId: string): Promise<Set<string>> {
  try {
    const { data } = await createServiceClient()
      .from("user_blocks")
      .select("blocker_id")
      .eq("blocked_id", userId);
    return new Set((data ?? []).map((r) => r.blocker_id as string));
  } catch {
    return new Set();
  }
}

/**
 * Group-chat push. The group never rings the BELL (see sendMessage), but a
 * phone in a pocket has no sidebar badge, so app users get a push: the chat
 * audience (admins ∪ chat members — notifyChatTeam's roster), minus the sender,
 * anyone who blocked the sender, and anyone already pushed via a mention bell.
 * Collapses into one notification stack per thread via threadId.
 */
function pushGroupMessage(
  ctx: SessionContext,
  text: string,
  alreadyNotified: string[],
  blockers: Promise<Set<string>>
) {
  after(async () => {
    try {
      const [{ data: admins }, { data: chat }, blocked] = await Promise.all([
        ctx.supabase
          .from("profiles")
          .select("id")
          .eq("kind", "member")
          .eq("is_admin", true),
        ctx.supabase
          .from("section_memberships")
          .select("user_id")
          .eq("section", "chat"),
        blockers,
      ]);
      const skip = new Set([ctx.userId, ...alreadyNotified, ...blocked]);
      const targets = [
        ...(admins ?? []).map((p) => p.id as string),
        ...(chat ?? []).map((m) => m.user_id as string),
      ].filter((id) => !skip.has(id));
      if (targets.length === 0) return;
      const first = (ctx.profile.full_name || ctx.profile.email).split(" ")[0];
      const path = `/messages/${GROUP_THREAD}`;
      await sendPush(targets, {
        title: `${first} · ${GROUP_LABEL}`,
        body: text.slice(0, 120),
        url: path,
        threadId: path,
      });
    } catch {
      /* push is best-effort — never fail the send */
    }
  });
}

/** A client-reported pixel dimension, bounded — or null if it isn't usable. */
function clampDimension(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
    return null;
  return Math.min(Math.round(value), MAX_IMAGE_DIMENSION);
}

export type SendImageInput = {
  path: string;
  width: number | null;
  height: number | null;
};

/** References a message can carry: the line it replies to, the task it shares. */
export type SendRefsInput = {
  replyToId?: string | null;
  taskId?: string | null;
};

/**
 * Send a chat message. `recipientId` null = the Work-team group chat.
 * `images` are already-uploaded bytes (browser → `chat-images` bucket
 * directly) — this only writes the index rows, same split as debug's
 * `addTaskImage`.
 *
 * Returns the inserted row (images included) so the thread view can
 * reconcile its optimistic append against the real id/timestamp.
 *
 * Notification contract (the anti-noise rule): a DIRECT message notifies the
 * recipient only when they have no unread from this sender yet — one bell per
 * unread thread, never one per line; it re-arms once they read. The group chat
 * never notifies — for 8 people a busy group day would bury every other
 * notification, and the sidebar badge already carries it. (It does send a
 * native PUSH to app users — see pushGroupMessage — which is not a bell row.)
 *
 * Blocks (0089): a DM across a block in either direction is refused with a
 * plain-words error; the database refuses it too.
 */
export async function sendMessage(
  recipientId: string | null,
  body: string,
  images: SendImageInput[] = [],
  /** User ids named with @ in this message. Group chat only — see notifyMentions. */
  mentions: string[] = [],
  refs: SendRefsInput = {}
): Promise<SendResult> {
  const stop = await blockIfReadOnly("chat");
  if (stop) return stop;
  const ctx = await getSessionContext();
  if (!canAccess(ctx, "chat"))
    return fail("You don't have access to chat.");

  const clean = body.trim().slice(0, MAX_MESSAGE_LEN);
  // A task card can travel alone, like an image can — a reply cannot, because
  // a bare quote with no answer says nothing.
  if (!clean && images.length === 0 && !refs.taskId)
    return fail("Write something or attach an image.");
  if (recipientId === ctx.userId)
    return fail("That's you.");
  if (recipientId !== null && !UUID.test(recipientId))
    return fail("They don't have access to chat.");

  // The client caps attachments too, but the client is not the authority. And a
  // path arriving from the browser must live under this sender's own prefix and
  // look like a key this app minted — otherwise a row could point anywhere in
  // the bucket. Dimensions are claims, so they get bounded rather than trusted.
  if (images.length > MAX_IMAGES_PER_MESSAGE)
    return fail(`A message can carry ${MAX_IMAGES_PER_MESSAGE} images.`);
  if (images.some((img) => !isChatImagePath(img.path, ctx.userId)))
    return fail("That image couldn't be attached.");
  const bounded = images.map((img) => ({
    path: img.path,
    width: clampDimension(img.width),
    height: clampDimension(img.height),
  }));

  let shouldNotify = false;
  if (recipientId) {
    // Recipient must be in the chat audience (admins ∪ work members) — RLS
    // can't cheaply ask that about the OTHER user, so the action does. The two
    // notification inputs ride the same wave, so none of this costs a trip.
    const [profile, membership, unread, lastMine, blocks] = await Promise.all([
      ctx.supabase
        .from("profiles")
        .select("id, is_admin, kind")
        .eq("id", recipientId)
        .maybeSingle(),
      ctx.supabase
        .from("section_memberships")
        .select("user_id")
        .eq("section", "chat")
        .eq("user_id", recipientId)
        .maybeSingle(),
      ctx.supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("sender_id", ctx.userId)
        .eq("recipient_id", recipientId)
        .is("read_at", null),
      // When did I last write to them? The other half of the quiet window.
      ctx.supabase
        .from("messages")
        .select("created_at")
        .eq("sender_id", ctx.userId)
        .eq("recipient_id", recipientId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      // A block in EITHER direction (0089). Service-role, because the half
      // where THEY blocked ME is invisible to my RLS. The pair filter is exact:
      // blocker <> blocked is a CHECK, so these two `in`s match only the two
      // orderings of this pair.
      (async () => {
        try {
          return await createServiceClient()
            .from("user_blocks")
            .select("blocker_id")
            .in("blocker_id", [ctx.userId, recipientId])
            .in("blocked_id", [ctx.userId, recipientId]);
        } catch {
          return { data: null };
        }
      })(),
    ]);
    // Not fatal if the lookup failed: messages_insert refuses a DM across a
    // block on its own; this only exists to say so in words.
    const blockRows = blocks.data ?? [];
    if (blockRows.some((b) => b.blocker_id === ctx.userId))
      return fail("You blocked them. Unblock them to send a message.");
    if (blockRows.length > 0)
      return fail("You can't message this person.");
    // A failed lookup is not a permissions answer. Reporting one as "they're
    // not in the chat audience" told the user their teammate had been removed
    // from Chat when the truth was a dropped request.
    if (profile.error || membership.error)
      return fail("Couldn't reach the server. Please try again.");
    // kind = 'member' first (0062): a client account is in no section and holds
    // no admin flag, so it already fails the audience test below — but this is
    // the one action that addresses another user by id, and "can I DM this id"
    // should answer "no" for an outsider on its own terms, not by accident.
    if (
      !profile.data ||
      profile.data.kind !== "member" ||
      !(profile.data.is_admin || membership.data)
    )
      return fail("They don't have access to chat.");

    /**
     * THE ANTI-NOISE CONTRACT, and why it needs two conditions.
     *
     * The rule is one bell per conversation, never one per line. It used to be
     * implemented as `priorUnread === 0` alone — notify when they have nothing
     * unread from me. That inverted in practice: the recipient's open thread
     * marked each line read the instant it arrived, so by my next line the
     * count was 0 again and it notified. The guard meant to suppress repeat
     * bells was being reset by the reader, once per line.
     *
     * So the count is now paired with a QUIET WINDOW, which no reader can
     * reset. Notify only when they have nothing unread from me AND I haven't
     * written to them recently. A conversation that has gone quiet re-arms; an
     * active back-and-forth stays silent.
     *
     * (The window can't be measured on the `notifications` table — RLS scopes
     * those rows to their recipient, so the sender can't see whether a bell
     * already exists. My own sent messages are readable, and answer the same
     * question.)
     */
    const quietSince = Date.now() - QUIET_WINDOW_MS;
    const lastAt = lastMine.data?.created_at;
    const quiet = !lastAt || new Date(lastAt).getTime() < quietSince;
    // Fail SAFE: an errored count used to fall through `?? 0` to "nothing
    // unread", so the guard's failure mode was always to send the bell.
    const noUnread = !unread.error && (unread.count ?? 0) === 0;
    shouldNotify = noUnread && quiet;
  }

  /**
   * Validate the refs BEFORE the insert, under this sender's own RLS — a
   * reply must point into this very thread (0049 also enforces it in the
   * database), and both ids must still exist: `on delete set null` protects
   * rows already written, but INSERTING a dangling id is an FK violation.
   *
   * A ref that fails is DROPPED, not fatal — the words still matter, and the
   * likely cause is a race (the task was deleted while the card sat in the
   * composer). The sender is told via the same non-fatal `warning` channel the
   * image path uses. Exception: a task-only send whose task vanished has
   * nothing left to say, so that one fails outright.
   */
  let replyRef: MessageReplyRef | null = null;
  let taskRef: MessageTaskRef | null = null;
  let refWarning: string | undefined;
  if (refs.replyToId || refs.taskId) {
    const [original, originalImage, task] = await Promise.all([
      refs.replyToId
        ? ctx.supabase
            .from("messages")
            .select("id, sender_id, recipient_id, body")
            .eq("id", refs.replyToId)
            .maybeSingle()
        : Promise.resolve(null),
      refs.replyToId
        ? ctx.supabase
            .from("message_images")
            .select("id", { count: "exact", head: true })
            .eq("message_id", refs.replyToId)
        : Promise.resolve(null),
      refs.taskId
        ? ctx.supabase
            .from("debug_tasks")
            .select("id, title, state, priority, kind")
            .eq("id", refs.taskId)
            .maybeSingle()
        : Promise.resolve(null),
    ]);

    if (refs.replyToId) {
      const o = original?.data;
      const sameThread =
        o != null &&
        (recipientId === null
          ? o.recipient_id === null
          : (o.sender_id === ctx.userId && o.recipient_id === recipientId) ||
            (o.sender_id === recipientId && o.recipient_id === ctx.userId));
      if (sameThread)
        replyRef = {
          id: o.id,
          sender_id: o.sender_id,
          body: o.body,
          has_image: (originalImage?.count ?? 0) > 0,
        };
      else refWarning = "Sent, but the replied-to message is gone.";
    }
    if (refs.taskId) {
      if (task?.data) taskRef = task.data as MessageTaskRef;
      else if (!clean && images.length === 0)
        return fail("That task no longer exists.");
      else refWarning = "Sent, but that task no longer exists.";
    }
  }

  const { data: row, error } = await ctx.supabase
    .from("messages")
    .insert({
      sender_id: ctx.userId,
      recipient_id: recipientId,
      body: clean,
      reply_to_id: replyRef?.id ?? null,
      task_id: taskRef?.id ?? null,
    })
    .select()
    .single();
  if (error) return fail(error);

  let imageRows: MessageImage[] = [];
  let warning: string | undefined = refWarning;
  if (bounded.length > 0) {
    const { data: inserted, error: imageError } = await ctx.supabase
      .from("message_images")
      .insert(
        bounded.map((img) => ({
          message_id: row.id,
          file_path: img.path,
          width: img.width,
          height: img.height,
        }))
      )
      .select();
    if (imageError) {
      /**
       * This used to try to undo both sides — remove the storage objects, then
       * delete the message row — and NEITHER could ever succeed: 0044 creates no
       * delete policy on `storage.objects` for this bucket, and 0042 none on
       * `messages` ("messages are a record"). RLS matched zero rows, PostgREST
       * reported success, both errors went unchecked, and the caller was told
       * the send had failed. The message was in fact committed and already
       * broadcast to everyone's realtime stream, so the user sent it again and
       * the thread showed it twice.
       *
       * So: be honest. The message stands, because it really is sent. Only the
       * pictures are missing, and that is what the sender is told.
       */
      warning = "Message sent, but the images couldn't be attached.";
    } else {
      imageRows = (inserted ?? []) as MessageImage[];
    }
  }

  const myName = ctx.profile.full_name || ctx.profile.email;

  if (recipientId && shouldNotify) {
    notifyUser(ctx, recipientId, {
      kind: "message",
      title: `${myName} sent you a message`,
      href: `/messages/${ctx.userId}`,
    });
  }

  /**
   * MENTIONS. Group chat only: in a DM the recipient is already notified by the
   * rule above, so naming them would just double it.
   *
   * The ids are validated against the real audience rather than trusted, then
   * recorded and notified. This is the ONLY thing that makes the group chat ring,
   * and only for the people deliberately named — the "group chat never notifies"
   * rule is otherwise untouched.
   */
  // Started once, shared by the mention filter and the group push below.
  const groupBlockers = recipientId ? null : blockersOf(ctx.userId);
  const mentioned: string[] = [];
  if (!recipientId && mentions.length > 0) {
    // The message is already saved, so nothing from here on may throw: the
    // sender would be told it failed and send it twice.
    try {
      const named = [...new Set(mentions)].filter((id) => id !== ctx.userId);
      const [audience, blocked] = await Promise.all([
        getGroupAudience(ctx),
        groupBlockers!,
      ]);
      // Someone who blocked me can't see this line (messages_select), so a
      // mention bell would point them at nothing.
      const valid = named.filter(
        (id) => audience.includes(id) && !blocked.has(id)
      );
      if (valid.length > 0) {
        const { error: mentionError } = await ctx.supabase
          .from("message_mentions")
          .insert(valid.map((id) => ({ message_id: row.id, user_id: id })));
        // A mention that failed to record must not notify — the bell would
        // point at a message that doesn't know it named anyone.
        if (mentionError) throw mentionError;
        for (const id of valid) {
          notifyUser(ctx, id, {
            kind: "message",
            title: `${myName} mentioned you in ${GROUP_LABEL}`,
            href: `/messages/${GROUP_THREAD}`,
          });
          mentioned.push(id);
        }
      }
    } catch {
      warning ??= "Message sent, but the people you mentioned weren't notified.";
    }
  }

  if (!recipientId) {
    const preview =
      clean ||
      (images.length > 0
        ? images.length === 1
          ? "Sent an image"
          : `Sent ${images.length} images`
        : "Shared a task");
    pushGroupMessage(ctx, preview, mentioned, groupBlockers!);
  }

  // refresh(), not revalidatePath("/messages"): the docs note that
  // revalidatePath from a Server Action "causes all previously visited pages to
  // refresh when navigated to again", which throws away the client router cache
  // that next.config.ts's staleTimes exists to keep warm. refresh() re-renders
  // the tree the sender is already looking at — which is all this needs — and
  // leaves every other section warm. Other people's clients learn about the new
  // line from realtime, not from this.
  refresh();
  return {
    ok: true,
    message: "Sent.",
    warning,
    row: {
      ...(row as Message),
      images: imageRows,
      reply_to: replyRef,
      task: taskRef,
    },
  };
}
