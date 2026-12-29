import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { weekday } from "@/lib/agreed/logic";
import { todayInIstanbul } from "@/lib/dates";
import { sendWeeklyDigest } from "@/lib/digest/send";
import { checkForQuiet, reportCheck } from "@/lib/system/checks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Every morning (vercel.json, 06:00 UTC, 09:00 in Istanbul): notice anything
 * that should have reported and didn't, and on Mondays send the weekly digest.
 * Tuesday tries again, in case Monday's run never happened; a week goes out once.
 * Authorised by `Authorization: Bearer $CRON_SECRET`, which Vercel sends.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const today = todayInIstanbul();
  const status: Record<string, unknown> = { today };

  if ([1, 2].includes(weekday(today))) {
    try {
      const sent = await sendWeeklyDigest(today);
      status.digest = sent ?? "already sent";
      await reportCheck("digest", { ok: true });
    } catch (e) {
      console.error("[cron/daily] digest", e instanceof Error ? e.message : "failed");
      Sentry.captureException(e);
      status.digest = "failed";
      await reportCheck("digest", { ok: false, detail: "It could not be put together. The function log on Vercel has the reason." });
    }
  }

  try {
    await reportCheck("daily", { ok: true });
    await checkForQuiet();
    status.checks = "ok";
  } catch (e) {
    console.error("[cron/daily] checks", e instanceof Error ? e.message : "failed");
    Sentry.captureException(e);
    status.checks = "failed";
  }
  return NextResponse.json(status);
}
