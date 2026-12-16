/**
 * OAuth 2.0 Protected Resource Metadata (RFC 9728) for the finance MCP endpoint.
 *
 * mcp-handler's 401 always points clients here (WWW-Authenticate:
 * resource_metadata=…), so this must answer with JSON, not the login page.
 *
 * Today the endpoint takes a static bearer API key (Finance → Settings → API
 * keys), so `authorization_servers` is empty: there is no OAuth flow yet.
 * PHASE 3 (docs/finance-v2/PHASE-1-REPORT.md §E): add the Supabase Auth issuer
 * here once it supports Dynamic Client Registration / Client ID Metadata
 * Documents, and the same endpoint starts accepting per-user OAuth tokens.
 */
// Reads the request origin (preview deployments have their own), so not static.
export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

export function GET(request: Request) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  return Response.json(
    {
      resource: `${origin}/api/mcp`,
      authorization_servers: [],
      bearer_methods_supported: ["header"],
      resource_name: "KaguOS Finance",
      resource_documentation: `${origin}/finance/settings/api-keys`,
    },
    { headers: { ...CORS, "Cache-Control": "public, max-age=3600" } }
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
