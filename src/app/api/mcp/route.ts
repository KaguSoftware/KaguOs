import { touchLastUsed, verifyApiKey } from "@/lib/fin/api-keys";
import { createFinanceMcpHandler } from "@/lib/fin/mcp";
import { apiDb, runApi } from "@/lib/platform-api/run";
import { registerPlatformTools } from "@/lib/platform-api/tools";

/**
 * The KaguOS MCP endpoint (Streamable HTTP): finance tools and platform tools. Authenticates itself with a bearer
 * API key, so the session-cookie proxy lets /api/mcp through (see
 * lib/supabase/proxy.ts). The service-role client is confined to this route's
 * lib (PLAN D8): every call re-checks fin_members and stamps source='mcp'.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = createFinanceMcpHandler({
  getDb: apiDb,
  verifyKey: (token) => verifyApiKey(apiDb(), token),
  onAuthenticated: (key) => touchLastUsed(apiDb(), key.keyId),
  register: (server, limiter) =>
    void registerPlatformTools(server, {
      limiter,
      run: (keyId, op, target, args) => runApi(apiDb(), keyId, op, target, args),
    }),
});

export { handler as GET, handler as POST, handler as DELETE };
