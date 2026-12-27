"use server";

import { revalidatePath } from "next/cache";
import { blockIfShowcase, getSessionContext, isClient } from "@/lib/data/session";
import { notifyEveryone } from "@/lib/actions/notify";
import type { ActionResult } from "@/lib/actions/account";

export type ReminderScope = "personal" | "team";

// Mirrors the reminders policies (0101).
const TEAM_ONLY: ActionResult = {
  ok: false,
  message: "Reminders are for the team only.",
};

export async function addReminder(
  text: string,
  scope: ReminderScope,
  /** Optional deadline (ISO date). Omitted/empty = an undated note. */
  dueOn?: string | null
): Promise<ActionResult> {
  const stop = await blockIfShowcase();
  if (stop) return stop;
  const ctx = await getSessionContext();
  if (isClient(ctx)) return TEAM_ONLY;
  const clean = text.trim().slice(0, 300);
  if (!clean) return { ok: false, message: "Write something first." };

  const { error } = await ctx.supabase.from("reminders").insert({
    scope,
    owner_id: scope === "personal" ? ctx.userId : null,
    text: clean,
    due_on: dueOn || null,
    created_by: ctx.userId,
  });
  if (error) return { ok: false, message: error.message };

  if (scope === "team") {
    notifyEveryone(ctx, {
      kind: "reminder_shared",
      title: `Team reminder: ${clean}`,
      href: "/",
    });
  }

  revalidatePath("/");
  return { ok: true, message: scope === "team" ? "Shared with the team." : "Added." };
}

export async function toggleReminder(
  id: string,
  done: boolean
): Promise<ActionResult> {
  const stop = await blockIfShowcase();
  if (stop) return stop;
  const ctx = await getSessionContext();
  if (isClient(ctx)) return TEAM_ONLY;
  const { error } = await ctx.supabase
    .from("reminders")
    .update({ done })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  // No revalidate — the client updates optimistically; a full dashboard
  // re-render on every tick is what made this feel dead.
  return { ok: true, message: "" };
}

export async function deleteReminder(id: string): Promise<ActionResult> {
  const stop = await blockIfShowcase();
  if (stop) return stop;
  const ctx = await getSessionContext();
  if (isClient(ctx)) return TEAM_ONLY;
  const { error } = await ctx.supabase.from("reminders").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "" };
}
