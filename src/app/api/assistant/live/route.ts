import { assistantBrain } from "@/lib/assistant/access";
import { BrainError } from "@/lib/assistant/brain";

/**
 * POST /api/assistant/live — a LiveKit room for the live-talk button.
 *
 * Body: {} or nothing. Out: the brain's { url, token, room, identity, expiresAt }
 * unchanged, or its error. Admins only here (the caller's own Kagu OS token,
 * never the service role key); the brain then answers only for Majed, because
 * the live voice answers as him. The phone joins `url` with `token` itself.
 */

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

function errorResponse(error: unknown): Response {
  const e = error instanceof BrainError ? error : new BrainError("internal", "Something went wrong.", 500);
  return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status, headers: NO_STORE });
}

/** Nothing, or exactly {}. Anything else is refused before the brain is called. */
async function emptyBody(request: Request): Promise<boolean> {
  const text = (await request.text().catch(() => "")).trim();
  if (text === "") return true;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length === 0;
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  let brain;
  try {
    ({ brain } = await assistantBrain());
  } catch (error) {
    return errorResponse(error);
  }

  if (!(await emptyBody(request))) {
    return Response.json({ error: { code: "invalid_request", message: "Send an empty JSON object." } }, { status: 400, headers: NO_STORE });
  }

  try {
    return Response.json(await brain.liveToken(), { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error);
  }
}
