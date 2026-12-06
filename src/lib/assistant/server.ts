import "server-only";
import { cache } from "react";
import { assistantBrain } from "./access";
import { BrainError, type BrainClient } from "./brain";
import type { StatusResponse } from "./brain-api";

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
