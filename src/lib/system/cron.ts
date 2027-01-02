import "server-only";
import { NextResponse } from "next/server";
import { reportCheck } from "@/lib/system/checks";
import type { CheckName } from "@/lib/system/names";

/**
 * Turns away a call to a scheduled job that isn't the scheduler's: null means go
 * ahead. Vercel sends `Authorization: Bearer $CRON_SECRET`, but only when that
 * variable is set for Production. Without it every run is turned away, so that
 * case answers 503, not 401, and says so on the System checks page.
 */
export async function refuseCron(request: Request, name: CheckName): Promise<NextResponse | null> {
  // Trimmed: a line break pasted along with the value never arrives in a header.
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    await reportCheck(name, { ok: false, detail: "CRON_SECRET is not set for the live site, so it can't run." });
    return NextResponse.json({ error: "not set up" }, { status: 503 });
  }
  if (request.headers.get("authorization") === `Bearer ${secret}`) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}
