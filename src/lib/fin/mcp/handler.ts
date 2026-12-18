import { createMcpHandler, withMcpAuth } from "mcp-handler";
import type { VerifiedKey } from "../api-keys";
import { RateLimiter } from "./limiter";
import { registerFinanceTools, type ToolDeps } from "./tools";

export type McpHandlerDeps = {
  /** Bearer token -> principal, or null. Injected (real = verifyApiKey on the service client). */
  verifyKey: (token: string) => Promise<VerifiedKey | null>;
  getDb: ToolDeps["getDb"];
  today?: ToolDeps["today"];
  limiter?: RateLimiter;
  /** Called after a successful auth (e.g. throttled last_used_at). Errors are swallowed. */
  onAuthenticated?: (key: VerifiedKey) => void | Promise<void>;
};

/**
 * The finance MCP endpoint as a `(Request) => Response` function.
 *
 * Auth v1 is a static bearer API key (PLAN D10). Tools only ever see a resolved
 * `{userId, keyId, scopes}` principal through `ctx.http.authInfo`, so adding
 * OAuth later changes `verifyKey` and nothing else.
 */
export function createFinanceMcpHandler(deps: McpHandlerDeps) {
  const limiter = deps.limiter ?? new RateLimiter(120, 60_000);
  const mcp = createMcpHandler(
    (server) => {
      registerFinanceTools(server, { getDb: deps.getDb, today: deps.today, limiter });
    },
    {
      serverInfo: { name: "kaguos-finance", version: "1.0.0" },
      instructions:
        "KaguOS Finance (internal management accounting for KaguSoftware, base currency TRY). Money is in MINOR units (kuruş/cents). Dates are YYYY-MM-DD. Call finance_reference_data first to get account/category/client ids. Every write tool defaults to a PREVIEW (confirm=false): show the user the preview and only call again with confirm=true once they agree. Nothing is ever deleted; corrections are reversing entries.",
    }
  );

  return withMcpAuth(
    mcp,
    async (_req, bearer) => {
      if (!bearer) return undefined;
      let key: VerifiedKey | null = null;
      try {
        key = await deps.verifyKey(bearer);
      } catch {
        return undefined;
      }
      if (!key) return undefined;
      try {
        await deps.onAuthenticated?.(key);
      } catch {
        /* best effort */
      }
      return {
        token: key.keyId,
        clientId: key.keyId,
        scopes: key.scopes,
        extra: { userId: key.userId, keyId: key.keyId },
      };
    },
    { required: true }
  );
}
