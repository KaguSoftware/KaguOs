import "server-only";
import { cache } from "react";
import { assistantBrain } from "./access";
import { BrainError, type BrainClient } from "./brain";
import type { StatusResponse } from "./brain-api";
import { conversationMessages, type AssistantUIMessage } from "./translate";

export type BrainState =
  | { online: true; brain: BrainClient; status: StatusResponse }
  | { online: false; brain: BrainClient | null; message: string };

/**
 * The brain and its status for this request, shared by the layout and the
 * page. Never throws for an offline brain: the panel shows why instead.
 */
export const getBrainState = cache(async (): Promise<BrainState> => {
  let brain: BrainClient | null = null;
  try {
    ({ brain } = await assistantBrain());
    return { online: true, brain, status: await brain.status() };
  } catch (error) {
    const message = error instanceof BrainError ? error.message : "Can't reach the assistant right now.";
    return { online: false, brain, message };
  }
});

/** What the chat screen and the tabs need of it, and all that is sent to the browser. */
export type BrainView = { isOwner: boolean; offline: string | null; pendingDrafts: number | null };

/** Never rejects, so a screen can be drawn first and this handed over as a promise. */
export async function getBrainView(): Promise<BrainView> {
  const state = await getBrainState();
  return state.online
    ? { isOwner: state.status.role === "owner", offline: null, pendingDrafts: state.status.pendingDrafts }
    : { isOwner: false, offline: state.message, pendingDrafts: null };
}

/** A past chat's messages, or null when it isn't this user's, is gone, or the Mac is away. Never rejects. */
export async function loadConversation(conversationId: string): Promise<AssistantUIMessage[] | null> {
  try {
    const { brain } = await assistantBrain();
    return conversationMessages(await brain.conversation(conversationId));
  } catch {
    return null;
  }
}
