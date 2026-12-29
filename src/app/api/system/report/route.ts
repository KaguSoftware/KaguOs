import { NextResponse } from "next/server";
import { z } from "zod";
import { checkForQuiet, reportCheck } from "@/lib/system/checks";
import { isOurWorkflow } from "@/lib/system/github-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({
  check: z.enum(["backup", "deploy"]),
  ok: z.boolean(),
  detail: z.string().max(300).optional(),
  url: z.string().max(300).startsWith("https://github.com/").optional(),
});

/** GitHub workflows say how they went (scripts/report-check.sh). */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  let ours = false;
  try {
    ours = await isOurWorkflow(token);
  } catch (e) {
    console.error("[system/report]", e instanceof Error ? e.message : "failed");
    return NextResponse.json({ error: "could not check the token" }, { status: 503 });
  }
  if (!ours) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const { check, ...result } = body.data;
  await reportCheck(check, result);
  // The daily job looks for silence too. Looking from here as well means that
  // if that job is the one that stopped, somebody still notices.
  await checkForQuiet().catch((e) => console.error("[system/report]", e instanceof Error ? e.message : "failed"));
  return NextResponse.json({ ok: true });
}
