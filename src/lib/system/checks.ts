import "server-only";
import { isReviewAccount } from "@/lib/data/session";
import { rowsOrThrow } from "@/lib/data/query";
import { absoluteUrl } from "@/lib/email/config";
import { sendEmails, type SendReport } from "@/lib/email/send";
import { teamAlertEmail } from "@/lib/email/templates";
import { sendPush } from "@/lib/push";
import { createServiceClient } from "@/lib/supabase/service";
import { CHECKS, isQuiet, type CheckName, type SystemCheck } from "@/lib/system/names";

const PAGE = "/admin/system";

/**
 * Say how an unattended job went. The admins hear about it when it breaks and
 * when it works again, not on every result in between: public.report_check()
 * decides which this is.
 *
 * Never throws: a job must not fail because reporting on it did.
 */
export async function reportCheck(
  name: CheckName,
  result: { ok: boolean; detail?: string | null; url?: string | null }
): Promise<void> {
  try {
    const { data: news, error } = await createServiceClient().rpc("report_check", {
      p_name: name,
      p_ok: result.ok,
      p_detail: result.detail ?? undefined,
      p_url: result.url ?? undefined,
    });
    if (error) {
      console.error(`[checks] ${name} not recorded:`, error.message);
      return;
    }
    if (news === "failed") await alertAdmins(name, `${CHECKS[name].label}: something failed`, result.detail);
    if (news === "recovered") await alertAdmins(name, `${CHECKS[name].label}: working again`);
  } catch (e) {
    console.error(`[checks] ${name}`, e instanceof Error ? e.message : "failed");
  }
}

/** The outcome of a batch of emails. A batch of none says nothing. */
export async function reportEmails(report: SendReport): Promise<void> {
  if (report.skipped) {
    await reportCheck("email", { ok: false, detail: "Email isn't set up: RESEND_API_KEY and EMAIL_FROM are missing." });
  } else if (report.failed > 0) {
    await reportCheck("email", {
      ok: false,
      detail: `${report.failed} of ${report.failed + report.sent} not sent. ${report.error ?? ""}`.trim(),
    });
  } else if (report.sent > 0) {
    await reportCheck("email", { ok: true });
  }
}

/** Fail anything that should have reported by now: a job that never ran can't say so itself. */
export async function checkForQuiet(now = new Date()): Promise<void> {
  const rows = await rowsOrThrow<SystemCheck>(
    createServiceClient().from("system_checks").select("name,ok,detail,url,checked_at,last_ok_at"),
    "system_checks"
  );
  for (const row of rows.filter((r) => isQuiet(r, now))) {
    await reportCheck(row.name as CheckName, {
      ok: false,
      // Not checked_at: noting the silence moves that.
      detail: `It should have run by now. ${row.last_ok_at ? `It last worked on ${row.last_ok_at.slice(0, 10)}.` : "It has never worked."}`,
    });
  }
}

async function alertAdmins(name: CheckName, title: string, detail?: string | null) {
  const db = createServiceClient();
  const rows = await rowsOrThrow<{ id: string; email: string }>(
    db.from("profiles").select("id, email").eq("kind", "member").eq("is_admin", true),
    "admins to alert"
  );
  const admins = rows.filter((p) => !isReviewAccount(p.email));
  if (admins.length === 0) return;

  const { error } = await db
    .from("notifications")
    .insert(admins.map((p) => ({ recipient_id: p.id, kind: "system_alert", title, href: PAGE })));
  if (error) console.error("[checks] alert not saved:", error.message);

  await sendPush(admins.map((p) => p.id), { title, body: detail ?? undefined, url: PAGE });

  // An email about email failing would only fail too.
  if (name === "email") return;
  const email = teamAlertEmail({
    heading: title,
    lines: [detail || "Nothing to do. This is only to let you know."],
    cta: { label: "Open system checks", href: absoluteUrl(PAGE) },
  });
  await reportEmails(
    await sendEmails(
      admins.map((p) => ({ to: p.email, subject: email.subject, html: email.html, text: email.text, tag: "system_alert" }))
    )
  );
}
