import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { z } from "zod";
import { assistantBrain } from "@/lib/assistant/access";
import { BrainError } from "@/lib/assistant/brain";
import { ChatRequestSchema } from "@/lib/assistant/brain-api";
import { readChatEvents } from "@/lib/assistant/sse";
import { translate, type AssistantUIMessage } from "@/lib/assistant/translate";

/**
 * POST /api/assistant/chat — the panel's chat, streamed.
 *
 * Body: { conversationId?, message, think? } (the brain's ChatRequest; the
 * panel's useChat sends only the newest message, the brain keeps history).
 * Out: the AI SDK's UI message stream, translated from the brain's events.
 */

// A Claude run can take a few minutes.
export const maxDuration = 300;
export const dynamic = "force-dynamic";

function errorResponse(error: unknown): Response {
  const e = error instanceof BrainError ? error : new BrainError("internal", "Something went wrong.", 500);
  return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status });
}

export async function POST(request: Request): Promise<Response> {
  let brain;
  try {
    ({ brain } = await assistantBrain());
  } catch (error) {
    return errorResponse(error);
  }

  const parsed = ChatRequestSchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) {
    return Response.json({ error: { code: "invalid_request", message: z.prettifyError(parsed.error) } }, { status: 400 });
  }

  let body: ReadableStream<Uint8Array>;
  try {
    // Closing the panel aborts the request, which stops the turn on the brain.
    body = await brain.chat(parsed.data, request.signal);
  } catch (error) {
    return errorResponse(error);
  }

  const stream = createUIMessageStream<AssistantUIMessage>({
    execute: async ({ writer }) => {
      await translate(readChatEvents(body), (chunk) => writer.write(chunk));
    },
    onError: () => "The assistant stopped before it finished. Try again.",
  });
  return createUIMessageStreamResponse({ stream });
}
