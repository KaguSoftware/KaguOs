import { assistantBrain } from "@/lib/assistant/access";
import { BrainError } from "@/lib/assistant/brain";

/**
 * POST /api/assistant/socket — a one-time ticket for the panel's WebSocket.
 *
 * Out: { url, ticket, expiresAt }. Admins only, checked here and again by the
 * brain with the caller's own Kagu OS token. The browser opens `url` with the
 * ticket itself (src/lib/assistant/socket.ts); the gate key stays on this server.
 */

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

export async function POST(): Promise<Response> {
  try {
    const { brain } = await assistantBrain();
    return Response.json(await brain.socketTicket(), { headers: NO_STORE });
  } catch (error) {
    const e = error instanceof BrainError ? error : new BrainError("internal", "Something went wrong.", 500);
    return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status, headers: NO_STORE });
  }
}
