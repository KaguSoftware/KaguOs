import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isWeekend } from "@/lib/fin/fx";
import { fetchAndStoreTcmb, materializeRecurring } from "@/lib/fin/service";
import { todayInIstanbul } from "@/lib/dates";
import { reportCheck } from "@/lib/system/checks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily job (vercel.json cron, weekdays 13:30 UTC): store today's TCMB
 * bulletin, then materialise due recurring occurrences as PENDING rows.
 * Authorised by `Authorization: Bearer $CRON_SECRET` (Vercel sends it).
 * Always answers 200 with a status JSON once authorised, so a missing 0091
 * migration or TCMB being down never makes the cron "fail" noisily. Nobody reads
 * that JSON, so failures also go to the log, and to Sentry without the details.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const today = todayInIstanbul();
  const status: Record<string, unknown> = { today };
  try {
    const db = createServiceClient();
    const tcmb = await fetchAndStoreTcmb(db, today);
    status.tcmb = tcmb;
    // No human behind the cron: updated_by null is allowed by the audit trigger.
    const m = await materializeRecurring(db, { userId: null, source: "recurring" }, today);
    status.recurring = { created: m.created.length, skippedExisting: m.skippedExisting, rulesAdvanced: m.rulesAdvanced, errors: m.errors };
    const problems = [...m.errors];
    if (!tcmb.ok && !isWeekend(today)) problems.push(tcmb.error);
    if (problems.length > 0) {
      problems.forEach((p) => console.error("[cron/finance]", p));
      Sentry.captureMessage(`Finance cron: ${problems.length} problem(s), see the function log`, "warning");
    }
    // A count only: the messages name amounts and clients, and an admin is not
    // always in Finance.
    await reportCheck("finance", {
      ok: problems.length === 0,
      detail: problems.length > 0 ? `${problems.length} problem(s). The function log on Vercel has them.` : null,
    });
  } catch (e) {
    console.error("[cron/finance]", e instanceof Error ? e.message : "failed");
    Sentry.captureException(e);
    status.error = "finance job failed (tables missing or database unreachable)";
    await reportCheck("finance", { ok: false, detail: "The job stopped before it finished." });
  }
  return NextResponse.json(status);
}
