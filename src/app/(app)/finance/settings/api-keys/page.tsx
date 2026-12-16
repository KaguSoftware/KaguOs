import type { Metadata } from "next";
import { headers } from "next/headers";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { ApiKeysPanel, type KeyRow } from "@/components/finance/settings/api-keys-panel";

export const metadata: Metadata = { title: "API keys" };

export default async function ApiKeysPage() {
  const ctx = await requireFinance();
  // Never select key_hash: the browser has no use for it.
  const rows = await rowsOrThrow(
    ctx.supabase
      .from("fin_api_keys")
      .select("id,user_id,name,key_prefix,scopes,created_at,last_used_at,revoked_at")
      .order("created_at", { ascending: false }),
    "fin_api_keys"
  );
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const keys: KeyRow[] = rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    prefix: r.key_prefix as string,
    scopes: r.scopes as string[],
    createdAt: r.created_at as string,
    lastUsedAt: (r.last_used_at as string | null) ?? null,
    revokedAt: (r.revoked_at as string | null) ?? null,
    mine: r.user_id === ctx.userId,
  }));
  return (
    <>
      <PageHeader
        title="API keys"
        back="/finance/settings"
        description="Keys let Claude read (and optionally write) your finance data."
      />
      <ApiKeysPanel keys={keys} endpoint={`${proto}://${host}/api/mcp`} />
    </>
  );
}
