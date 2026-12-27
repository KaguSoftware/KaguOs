"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { blockIfShowcase, getSessionContext, getUserId } from "@/lib/data/session";
import { assistantBrain } from "@/lib/assistant/access";
import { BrainError } from "@/lib/assistant/brain";
import type { Draft } from "@/lib/assistant/brain-api";
import { conversationMessages, type AssistantUIMessage } from "@/lib/assistant/translate";

/**
 * The assistant panel's server actions. Drafts go to the brain, which runs an
 * approved draft and checks again that the caller is Majed. Urgent alerts go
 * to Supabase as the signed-in user (RLS decides; no service role key).
 */

export type AssistantResult<T = undefined> = { ok: true; message: string; data: T } | { ok: false; message: string };

const BRAIN_MESSAGES: Partial<Record<string, string>> = {
  forbidden: "Only Majed can decide on drafts.",
  not_pending: "That draft was already decided.",
  stale: "The draft changed since you opened it. Look at it again before approving.",
  expired: "That draft expired. Ask the assistant again.",
  invalid_payload: "That edit doesn't fit this draft.",
  not_found: "That draft is gone.",
};

function failure(error: unknown): { ok: false; message: string } {
  if (error instanceof BrainError) return { ok: false, message: BRAIN_MESSAGES[error.code] ?? error.message };
  return { ok: false, message: "Something went wrong. Please try again." };
}

const Id = z.uuid();
const Hash = z.string().regex(/^[0-9a-f]{64}$/);

// ── Drafts ──────────────────────────────────────────────────────────────────

export async function approveDraft(draftId: string, payloadHash: string): Promise<AssistantResult<Draft>> {
  if (!Id.safeParse(draftId).success || !Hash.safeParse(payloadHash).success) return { ok: false, message: "That draft isn't valid." };
  try {
    const { brain } = await assistantBrain();
    const draft = await brain.approve(draftId, payloadHash).catch(async (error: unknown) => {
      // 503: no answer came back, but the brain may have run the draft all the same.
      if (!(error instanceof BrainError) || error.code !== "unreachable" || error.status !== 503) throw error;
      return brain.draft(draftId).catch(() => null);
    });
    revalidatePath("/assistant", "layout");
    if (!draft || draft.status === "pending") {
      return { ok: false, message: "No answer from the assistant. It may have gone through. Check Approvals before trying again." };
    }
    if (draft.status === "cancelled" || draft.status === "expired") return { ok: false, message: `That draft is ${draft.status}. Nothing was run.` };
    if (draft.status === "failed") return { ok: false, message: draft.error ? `Approved, but it failed: ${draft.error}` : "Approved, but it failed." };
    return { ok: true, message: "Approved.", data: draft };
  } catch (error) {
    return failure(error);
  }
}

/** `payloadJson` is the edited payload as JSON text, from the approval card's editor. */
export async function editDraft(draftId: string, payloadJson: string): Promise<AssistantResult<Draft>> {
  if (!Id.safeParse(draftId).success) return { ok: false, message: "That draft isn't valid." };
  let payload: unknown;
  try {
    payload = JSON.parse(payloadJson);
  } catch {
    return { ok: false, message: "The edit isn't valid JSON." };
  }
  try {
    const { brain } = await assistantBrain();
    const draft = await brain.edit(draftId, payload);
    revalidatePath("/assistant", "layout");
    return { ok: true, message: "Saved. Check it, then approve.", data: draft };
  } catch (error) {
    return failure(error);
  }
}

export async function cancelDraft(draftId: string, reason?: string): Promise<AssistantResult<Draft>> {
  if (!Id.safeParse(draftId).success) return { ok: false, message: "That draft isn't valid." };
  const why = reason?.trim().slice(0, 500) || undefined;
  try {
    const { brain } = await assistantBrain();
    const draft = await brain.cancel(draftId, why);
    revalidatePath("/assistant", "layout");
    return { ok: true, message: "Cancelled.", data: draft };
  } catch (error) {
    return failure(error);
  }
}

export async function rateTurn(turnId: string, rating: "up" | "down"): Promise<AssistantResult> {
  if (!Id.safeParse(turnId).success || (rating !== "up" && rating !== "down")) return { ok: false, message: "Can't rate that." };
  try {
    const { brain } = await assistantBrain();
    await brain.feedback(turnId, rating);
    return { ok: true, message: "Thanks.", data: undefined };
  } catch (error) {
    return failure(error);
  }
}

/**
 * The voice chat as the brain stored it: the one live talk (and push-to-talk)
 * is continuing. The chat loads it when a live conversation ends, so what was
 * just said becomes an ordinary chat that can be read, rated and continued.
 * Null when there is none or the brain can't be reached.
 */
export async function loadVoiceChat(): Promise<AssistantUIMessage[] | null> {
  try {
    const { brain } = await assistantBrain();
    const voice = (await brain.conversations()).find((c) => c.voice);
    if (!voice) return null;
    return conversationMessages(await brain.conversation(voice.conversationId));
  } catch {
    return null;
  }
}

// ── Urgent ──────────────────────────────────────────────────────────────────

const EntitySchema = z.enum(["debug_task", "project_milestone", "project", "test_case", "reminder", "idea"]);
export type UrgentEntity = z.infer<typeof EntitySchema>;

/** Majed marks something as urgent: any change to it by someone else pushes to his phone. */
export async function markUrgent(entity: UrgentEntity, entityId: string): Promise<AssistantResult<string>> {
  if (!EntitySchema.safeParse(entity).success || !Id.safeParse(entityId).success) return { ok: false, message: "Can't mark that." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assistant_mark_urgent", { p_entity: entity, p_entity_id: entityId });
  if (error || typeof data !== "string") return { ok: false, message: "Only Majed can mark things as urgent." };
  revalidatePath("/assistant/urgent");
  return { ok: true, message: "Marked urgent. You'll get a push when someone changes it.", data };
}

export async function unmarkUrgent(markId: string): Promise<AssistantResult> {
  if (!Id.safeParse(markId).success) return { ok: false, message: "Can't unmark that." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("assistant_unmark_urgent", { p_mark_id: markId });
  if (error) return { ok: false, message: "Couldn't unmark it." };
  revalidatePath("/assistant/urgent");
  return { ok: true, message: "No longer urgent.", data: undefined };
}

const UrgentMessageSchema = z.object({
  message: z.string().trim().min(1, "Write a message.").max(500, "Keep it under 500 characters."),
  url: z
    .string()
    .regex(/^\/[A-Za-z0-9/_?=&.-]*$/)
    .optional(),
});

/** Any team member sends Majed an urgent push. The database sends it, only to his devices. */
export async function sendUrgentAlert(message: string, url?: string): Promise<AssistantResult> {
  const stop = await blockIfShowcase();
  if (stop) return stop;

  const parsed = UrgentMessageSchema.safeParse({ message, url: url || undefined });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Write a message." };

  const supabase = await createClient();
  if (!(await getUserId(supabase))) return { ok: false, message: "Sign in to Kagu OS." };
  const ctx = await getSessionContext();
  if (ctx.kind !== "member") return { ok: false, message: "Only Kagu team members can send urgent alerts." };

  const { error } = await supabase.rpc("assistant_send_urgent", { p_message: parsed.data.message, p_url: parsed.data.url ?? "/" });
  if (error) {
    return { ok: false, message: error.code === "23514" ? error.message : "Couldn't send the alert. Try again." };
  }
  return { ok: true, message: "Sent. Majed's phone will buzz.", data: undefined };
}
