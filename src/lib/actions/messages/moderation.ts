"use server";

import { refresh } from "next/cache";
import { canAccess, getSessionContext, isClient } from "@/lib/data/session";
import { notifyAdmins } from "@/lib/actions/notify";
import { createServiceClient } from "@/lib/supabase/service";
import {
  MAX_REPORT_REASON,
  REMOVED_BODY,
} from "@/components/messages/moderation";
import { fail, type ActionResult } from "@/lib/action-result";
import { UUID } from "@/lib/actions/messages/uuid";

/* ------------------------------------------------------------------------
 * Moderation (0089): report a message, block a person, admins resolve.
 *
 * Report and block are NOT gated on write access: a view-only chat member can
 * still be harassed, and protecting yourself is personal state, not section
 * content (0053's rule). They are gated on chat access, and closed to showcase
 * and client accounts like every other chat action.
 * ---------------------------------------------------------------------- */

/** ActionResult minus its `null` arm — these actions always answer. */
export type ModerationResult = NonNullable<ActionResult>;

async function moderationContext() {
  const ctx = await getSessionContext();
  if (ctx.showcase)
    return {
      ctx,
      stop: fail("Not available in showcase.") as ModerationResult,
    };
  if (isClient(ctx) || !canAccess(ctx, "chat"))
    return {
      ctx,
      stop: fail("You don't have access to chat.") as ModerationResult,
    };
  return { ctx, stop: null };
}

/**
 * Report a message to the admins. RLS only accepts a report on a message the
 * reporter can actually see and didn't write. One open report per person per
 * message: a second tap says "already reported" instead of stacking rows.
 */
export async function reportMessage(
  messageId: string,
  reason: string
): Promise<ModerationResult> {
  const { ctx, stop } = await moderationContext();
  if (stop) return stop;
  if (!UUID.test(messageId))
    return fail("That message can't be reported.");
  const clean = reason.trim().slice(0, MAX_REPORT_REASON) || null;

  const { data: existing, error: lookupError } = await ctx.supabase
    .from("message_reports")
    .select("id")
    .eq("message_id", messageId)
    .eq("reporter_id", ctx.userId)
    .is("resolved_at", null)
    .limit(1)
    .maybeSingle();
  if (lookupError)
    return fail("Couldn't reach the server. Please try again.");
  if (existing)
    return { ok: true, message: "Already reported — an admin will look at it." };

  const { error } = await ctx.supabase.from("message_reports").insert({
    message_id: messageId,
    reporter_id: ctx.userId,
    reason: clean,
  });
  // The likely cause is RLS: the message is gone, invisible to me, or mine.
  if (error) return fail("That message can't be reported.");

  const myName = ctx.profile.full_name || ctx.profile.email;
  notifyAdmins(ctx, {
    kind: "message",
    title: `${myName} reported a chat message`,
    href: "/admin#reports",
  });
  return { ok: true, message: "Reported. An admin will review it." };
}

/**
 * Block someone: their messages disappear for me (messages_select) and DMs
 * stop in both directions (messages_insert). Idempotent.
 */
export async function blockUser(userId: string): Promise<ModerationResult> {
  const { ctx, stop } = await moderationContext();
  if (stop) return stop;
  if (!UUID.test(userId) || userId === ctx.userId)
    return fail("That person can't be blocked.");

  const { error } = await ctx.supabase
    .from("user_blocks")
    .insert({ blocker_id: ctx.userId, blocked_id: userId });
  // 23505: already blocked — the outcome the caller asked for.
  if (error && error.code !== "23505")
    return fail("Couldn't block them. Please try again.");

  refresh();
  return { ok: true, message: "Blocked." };
}

export async function unblockUser(userId: string): Promise<ModerationResult> {
  const { ctx, stop } = await moderationContext();
  if (stop) return stop;
  if (!UUID.test(userId))
    return fail("That person can't be unblocked.");

  const { error } = await ctx.supabase
    .from("user_blocks")
    .delete()
    .eq("blocker_id", ctx.userId)
    .eq("blocked_id", userId);
  if (error)
    return fail("Couldn't unblock them. Please try again.");

  refresh();
  return { ok: true, message: "Unblocked." };
}

/**
 * Admin: close a report. 'dismissed' closes just this one. 'removed' takes the
 * message down and closes every open report against it.
 *
 * HOW REMOVAL WORKS, and why it isn't a delete. Messages are a record (0042),
 * and a hard delete would cascade away the reports that justified it and blank
 * every reply's quote card. So the row stays: its body becomes REMOVED_BODY,
 * its task card is cleared, and its images go (index rows and bucket objects —
 * the bytes are what's harmful, not the pointer). The authenticated role has no
 * grant to do any of that (0045), deliberately, so it runs through the service
 * client, and only after the explicit admin check below. The UPDATE reaches
 * open threads over realtime; thread.tsx drops the images when it sees the
 * marker.
 */
export async function resolveReport(
  reportId: string,
  resolution: "dismissed" | "removed"
): Promise<ModerationResult> {
  const ctx = await getSessionContext();
  if (!ctx.isAdmin || ctx.showcase)
    return fail("Only an admin can do that.");
  if (!UUID.test(reportId) || !["dismissed", "removed"].includes(resolution))
    return fail("That report can't be resolved.");

  const { data: report, error: reportError } = await ctx.supabase
    .from("message_reports")
    .select("id, message_id, resolved_at")
    .eq("id", reportId)
    .maybeSingle();
  if (reportError)
    return fail("Couldn't reach the server. Please try again.");
  if (!report) return fail("That report no longer exists.");
  if (report.resolved_at)
    return { ok: true, message: "Already resolved." };

  const stamp = {
    resolved_at: new Date().toISOString(),
    resolved_by: ctx.userId,
    resolution,
  };

  if (resolution === "removed") {
    const service = createServiceClient();
    const { data: images, error: imagesError } = await service
      .from("message_images")
      .select("file_path")
      .eq("message_id", report.message_id);
    if (imagesError)
      return fail("Couldn't remove the message. Please try again.");

    const { error: bodyError } = await service
      .from("messages")
      .update({ body: REMOVED_BODY, task_id: null })
      .eq("id", report.message_id);
    if (bodyError)
      return fail("Couldn't remove the message. Please try again.");

    const paths = (images ?? []).map((i) => i.file_path as string);
    if (paths.length > 0) {
      const [{ error: rowsError }, { error: storageError }] = await Promise.all([
        service.from("message_images").delete().eq("message_id", report.message_id),
        service.storage.from("chat-images").remove(paths),
      ]);
      if (rowsError || storageError) {
        // The words are already down; say plainly that the pictures aren't,
        // and leave the report open so Remove can be pressed again.
        return fail("The text was removed, but its images weren't. Try again.");
      }
    }

    const { error } = await ctx.supabase
      .from("message_reports")
      .update(stamp)
      .eq("message_id", report.message_id)
      .is("resolved_at", null);
    if (error)
      return fail("Removed, but the report didn't close. Try again.");
  } else {
    const { error } = await ctx.supabase
      .from("message_reports")
      .update(stamp)
      .eq("id", reportId);
    if (error)
      return fail("Couldn't dismiss it. Please try again.");
  }

  refresh();
  return {
    ok: true,
    message: resolution === "removed" ? "Message removed." : "Report dismissed.",
  };
}
