import { createClient } from "@supabase/supabase-js";
import { touchLastUsed, verifyApiKey } from "@/lib/fin/api-keys";
import { createFinanceMcpHandler } from "@/lib/fin/mcp";

/**
 * Finance MCP endpoint (Streamable HTTP). Authenticates itself with a bearer
 * API key, so the session-cookie proxy lets /api/mcp through (see
 * lib/supabase/proxy.ts). The service-role client is confined to this route's
 * lib (PLAN D8): every call re-checks fin_members and stamps source='mcp'.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

let cached: ReturnType<typeof createClient> | null = null;
function serviceDb() {
  cached ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return cached;
}

const handler = createFinanceMcpHandler({
  getDb: serviceDb,
  verifyKey: (token) => verifyApiKey(serviceDb(), token),
  onAuthenticated: (key) => touchLastUsed(serviceDb(), key.keyId),
});

export { handler as GET, handler as POST, handler as DELETE };
