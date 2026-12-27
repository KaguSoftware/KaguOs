import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ApiKeysPanel, type KeyRow } from "@/components/admin/api-keys-panel";
import { PageHeader } from "@/components/shell/page-header";
import { getSessionContext } from "@/lib/data/session";
import { rowsOrThrow } from "@/lib/data/query";
import { isFinanceMember } from "@/lib/fin/access";

export const metadata: Metadata = { title: "API" };

export default async function ApiPage() {
  const ctx = await getSessionContext();
  // A finance member who isn't an admin keeps the finance keys they had.
  const finance = await isFinanceMember(ctx);
  if (!ctx.isAdmin && !finance) notFound();
  const [rows, h] = await Promise.all([
    // Never select key_hash: the browser has no use for it.
    rowsOrThrow(
      ctx.supabase
        .from("fin_api_keys")
        .select("id,user_id,name,key_prefix,scopes,created_at,last_used_at,revoked_at")
        .order("created_at", { ascending: false }),
      "fin_api_keys"
    ),
    headers(),
  ]);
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
        title="API"
        back={ctx.isAdmin ? "/admin" : "/finance/settings"}
        description="Keys let Claude or your own programs use KaguOS. A key can do what you can do, and no more."
      />
      <ApiKeysPanel keys={keys} origin={`${proto}://${host}`} platform={ctx.isAdmin} finance={finance} />
    </>
  );
}
