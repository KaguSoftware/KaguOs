import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { fetchAndStoreTcmb, materializeRecurring, todayIstanbul } from "@/lib/fin/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily job (vercel.json cron, weekdays 13:30 UTC): store today's TCMB
 * bulletin, then materialise due recurring occurrences as PENDING rows.
 * Authorised by `Authorization: Bearer $CRON_SECRET` (Vercel sends it).
 * Always answers 200 with a status JSON once authorised, so a missing 0091
 * migration or TCMB being down never makes the cron "fail" noisily.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const today = todayIstanbul();
  const status: Record<string, unknown> = { today };
  try {
    const db = createServiceClient();
    status.tcmb = await fetchAndStoreTcmb(db, today);
    // No human behind the cron: updated_by null is allowed by the audit trigger.
    const m = await materializeRecurring(db, { userId: null, source: "recurring" }, today);
    status.recurring = { created: m.created.length, skippedExisting: m.skippedExisting, rulesAdvanced: m.rulesAdvanced, errors: m.errors };
  } catch (e) {
    console.error("[cron/finance]", e instanceof Error ? e.message : "failed");
    status.error = "finance job failed (tables missing or database unreachable)";
  }
  return NextResponse.json(status);
}
