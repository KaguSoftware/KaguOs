import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** How long the database may take before we call it down. */
export const DB_TIMEOUT_MS = 3000;

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/**
 * Liveness + database probe for uptime monitors, Docker HEALTHCHECK and the
 * Coolify health check. Public on purpose (see SELF_AUTH_PATHS in
 * lib/supabase/proxy.ts): a monitor has no session.
 *
 * One head-only select of at most one row through the service-role client
 * (no RLS evaluation, no row data transferred). Failure detail goes to the
 * server log only; the response never carries messages, URLs or keys.
 */
export async function GET() {
  const started = Date.now();
  let dbOk = false;
  try {
    const { error } = await createServiceClient()
      .from("profiles")
      .select("id", { head: true })
      .eq("kind", "member")
      .limit(1)
      .abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS));
    if (error) console.error("[health] db check failed:", error.code ?? "unknown");
    dbOk = !error;
  } catch (e) {
    console.error("[health] db check failed:", e instanceof Error ? e.name : "unknown");
  }

  if (!dbOk) {
    return NextResponse.json({ status: "degraded", db: "error" }, { status: 503, headers: NO_STORE });
  }
  return NextResponse.json(
    {
      status: "ok",
      db: "ok",
      latencyMs: Date.now() - started,
      // Set by the CI/Docker build when known; absent otherwise.
      ...(process.env.APP_VERSION ? { version: process.env.APP_VERSION } : {}),
    },
    { headers: NO_STORE },
  );
}
