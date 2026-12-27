import "server-only";
import { after } from "next/server";
import { touchLastUsed, verifyApiKey, type VerifiedKey } from "@/lib/fin/api-keys";
import { RateLimiter } from "@/lib/fin/mcp";
import { apiDb, runApi, type ApiOp } from "@/lib/platform-api/run";

const limiter = new RateLimiter(120, 60_000);
const MAX_BODY = 256 * 1024;

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export const apiError = (status: number, message: string, headers?: Record<string, string>) =>
  reply(status, { error: message }, headers);

/** Key, rate limit, call, answer: every /api/v1 route is this plus its arguments. */
export async function serve(
  request: Request,
  build: (key: VerifiedKey) => Promise<{ op: ApiOp; target?: string; args?: Record<string, unknown> } | Response>
): Promise<Response> {
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  let key: VerifiedKey | null;
  try {
    key = await verifyApiKey(apiDb(), token);
  } catch (e) {
    console.error("[api] key lookup:", e instanceof Error ? e.message : "failed");
    return apiError(503, "The key could not be checked just now. Try again.");
  }
  if (!key) return apiError(401, "Send a valid key: Authorization: Bearer <key>.", { "WWW-Authenticate": "Bearer" });
  if (!limiter.take(key.keyId)) return apiError(429, "At most 120 requests a minute for each key.", { "Retry-After": "60" });
  const { keyId } = key;
  after(() => touchLastUsed(apiDb(), keyId));

  const call = await build(key);
  if (call instanceof Response) return call;
  const res = await runApi(apiDb(), keyId, call.op, call.target, call.args);
  return res.ok ? reply(call.op === "create" ? 201 : 200, { data: res.data }) : apiError(res.status, res.message);
}

/** The request's JSON object, or the answer that says why it isn't one. */
export async function readObject(request: Request): Promise<Record<string, unknown> | Response> {
  const text = await request.text();
  if (text.length > MAX_BODY) return apiError(413, "The request is too large.");
  try {
    const body: unknown = JSON.parse(text || "{}");
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    /* answered below */
  }
  return apiError(400, "Send a JSON object.");
}
