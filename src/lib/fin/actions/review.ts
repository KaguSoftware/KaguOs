"use server";

import type { ActionResult } from "@/lib/actions/account";
import { guard, refresh } from "./shared";

/**
 * Resolve a review flag. The flagged record itself is never touched here: the
 * correction (a reversal, a partner-ledger entry, a recategorisation) is made
 * separately, through the UI or the MCP connector, and audited there. This only
 * records that someone looked and what they decided. Flags are never deleted.
 */
export async function resolveReviewFlag(id: string, note: string): Promise<ActionResult> {
  const { stop, ctx } = await guard();
  if (stop || !ctx) return stop;
  const resolution = note.trim();
  if (!resolution) return { ok: false, message: "Say what you decided, so the record explains itself later." };
  if (resolution.length > 1000) return { ok: false, message: "Keep the note under 1,000 characters." };
  const { error } = await ctx.supabase
    .from("fin_review_flags")
    .update({ resolved_at: new Date().toISOString(), resolution_note: resolution, updated_by: ctx.userId, source: "ui" })
    .eq("id", id)
    .is("resolved_at", null);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true, message: "Marked as reviewed." };
}
