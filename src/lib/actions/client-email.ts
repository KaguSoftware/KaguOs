"use server";

import { createHash } from "node:crypto";
import { getIntakePack } from "@/lib/data/intake";
import { getProjectMilestones } from "@/lib/data/portal";
import { selectOrThrow } from "@/lib/data/query";
import type { SessionContext } from "@/lib/data/session";
import { guard, text } from "@/lib/actions/portal-write";
import type { ActionResult } from "@/lib/actions/account";
import { parseLocale } from "@/lib/locale";
import { hasPack } from "@/lib/intake";
import { buildClientEmail, type MailableProject } from "@/lib/email/client-mail";
import { CLIENT_EMAIL_TAGS, parseClientEmailKind } from "@/lib/email/kinds";
import { clientRecipients } from "@/lib/email/recipients";
import { sendEmails } from "@/lib/email/send";

/**
 * The three emails KaguOs sends to a customer, all fired by hand from the
 * project's own pages.
 *
 * ── Why by hand, and not from a trigger on the row ─────────────────────────
 *
 * Because the obvious triggers are all wrong. "Email on every milestone update"
 * fires while a producer is mid-edit and mails a client four times in a minute
 * about a plan that was being rearranged, not progressed. "Email when the pack
 * goes stale" needs a definition of stale that nobody has, and a client who is
 * deliberately waiting on their accountant gets nagged weekly for it. "Email
 * when a payment falls due" would dun a customer for an invoice we had not got
 * round to raising. The person who knows the message is worth sending is the
 * person who made the change, and they are already looking at the page it
 * happened on.
 *
 * What the button removes is the retyping, not the judgement: the numbers, the
 * link and the language come from the same data the page is rendering.
 *
 * ── One action, a kind on the wire ─────────────────────────────────────────
 *
 * It was two exported actions, one per email, back when the page decided which
 * one you got. The send box now carries the choice (`lib/email/kinds.ts`), and
 * a dial with three positions is one action with a narrowed argument rather
 * than three endpoints the component has to keep a lookup table for. Everything
 * that differs between the three lives in `email/client-mail.ts`; everything
 * that is the same — who may send, who receives, what comes back in a toast —
 * lives here and is written once.
 *
 * ── The guard ──────────────────────────────────────────────────────────────
 *
 * `guard()` from `portal-write.ts`, unchanged and for the same reason it exists
 * there: this is a thing addressed to a customer, so the people who may send it
 * are exactly the people who may publish to the portal — edit on Work or on
 * Management, never a client, never showcase. Reusing it rather than writing a
 * third opinion is the whole point of that file.
 *
 * ⚠️ Showcase is refused by the guard, which matters more here than anywhere
 * else it is applied: a demo runs on fake rows in front of a room, and the one
 * thing that must never escape a demo is an email.
 *
 * ── Failure is reported, not swallowed ─────────────────────────────────────
 *
 * The opposite of `notify.ts` and `email/team.ts`, deliberately. Those fire
 * inside `after()` because nobody asked for them; this is somebody pressing
 * Send and watching for a result, and "sent to 2 people" versus "the domain
 * isn't verified" is the difference between knowing and assuming a client was
 * told.
 */

/** The note box, bounded. It reaches a customer verbatim, so it is trimmed and capped. */
const MAX_NOTE = 1000;

/** "Sent to 2 people." — the toast, and the one sentence worth getting right. */
function report(sent: number, failed: number, skipped: boolean, error: string | null): ActionResult {
  if (skipped) {
    return {
      ok: false,
      message: "Email isn't configured on this environment — set RESEND_API_KEY and EMAIL_FROM.",
    };
  }
  if (sent === 0) {
    return { ok: false, message: error ?? "Nothing was sent." };
  }
  if (failed > 0) {
    // Not ok, so the box keeps its note and its send id: pressing Send again
    // then reaches only the people this one missed.
    return {
      ok: false,
      message: `Sent to ${sent}, but ${failed} failed. Press Send again to retry only those. ${error}`,
    };
  }
  return { ok: true, message: `Sent to ${sent} ${sent === 1 ? "person" : "people"}.` };
}

/**
 * Same discriminated-union shape as `Guarded` in portal-write.ts, and for the
 * same reason: an early return that carries a message has to be distinguishable
 * from a success at the type level, or every call site needs a non-null
 * assertion to reach the context it was handed.
 */
type Opened =
  | { stop: { ok: false; message: string }; ctx?: undefined; project?: undefined; recipients?: undefined }
  | {
      stop?: undefined;
      ctx: SessionContext;
      project: MailableProject;
      recipients: { userId: string; email: string; name: string | null }[];
    };

/** Shared preamble: check the caller, then read the project they named. */
async function open(projectId: string): Promise<Opened> {
  const { ctx, stop } = await guard(projectId);
  if (stop) return { stop };

  const { data: project } = await selectOrThrow(
    ctx.supabase
      .from("projects")
      .select("id, name, intake_pack")
      // Real projects only. The guard has already refused a showcase SESSION.
      // This refuses a demo ROW reached from a normal one: two different holes.
      // Mail is not the place to assume the first covers the second.
      .eq("id", projectId)
      .eq("is_demo", false)
      .maybeSingle(),
    "project for email"
  );
  if (!project) {
    return { stop: { ok: false as const, message: "That project no longer exists." } };
  }

  const recipients = await clientRecipients(ctx, projectId);
  if (recipients.length === 0) {
    return {
      stop: {
        ok: false as const,
        message: "Nobody has a client account on this project yet — share it in Admin first.",
      },
    };
  }

  return { ctx, project: project as MailableProject, recipients };
}

/**
 * Write one of the three, to every client account on the project.
 *
 * `rawKind` and `rawLocale` arrive from a client component, so they are strings
 * until proven otherwise — both are narrowed by their own parser exactly as the
 * portal's layout narrows the locale cookie, because between them they decide
 * which query runs and which words a customer reads.
 */
export async function sendClientEmail(
  projectId: string,
  rawKind: string,
  rawLocale: string,
  rawNote: string,
  /** One id per send, repeated by the box when it retries that same send. */
  sendId: string
): Promise<ActionResult> {
  const opened = await open(projectId);
  if (opened.stop) return opened.stop;
  const { ctx, project, recipients } = opened;

  const kind = parseClientEmailKind(rawKind);
  const locale = parseLocale(rawLocale);
  const note = text(rawNote, MAX_NOTE);

  // A project with no input pack has nothing to remind anyone about. Refused in
  // words, rather than by building a reminder out of the general pack that its
  // key would otherwise fall back to and mailing a client a chase for a
  // questionnaire they cannot open.
  if (kind === "inputs" && !hasPack(project.intake_pack)) {
    return {
      ok: false,
      message: "That project has no input pack, so there is nothing to remind them about.",
    };
  }

  if (kind === "inputs") {
    const pack = await getIntakePack(ctx, project.id, project.intake_pack);
    if (pack.header?.submitted_at) {
      return {
        ok: false,
        message: "They have already sent their input pack, so there is nothing to remind them about.",
      };
    }
    if (pack.progress.done >= pack.progress.total) {
      return {
        ok: false,
        message: "Everything required in the input pack is filled in, so there is nothing to remind them about.",
      };
    }
  }

  if (kind === "progress") {
    const milestones = await getProjectMilestones(ctx, [project.id]);
    if (!milestones.some((m) => m.visible_to_client && !m.parent_id)) {
      return {
        ok: false,
        message: "The client can't see any phases yet, so there is no progress to tell them about. Publish one first.",
      };
    }
  }

  const email = await buildClientEmail(ctx, project, kind, locale, note);

  // The content is part of the key because Resend refuses a repeated key whose
  // body changed, which would fail everyone if the numbers moved before a retry.
  const content = createHash("sha256")
    .update(JSON.stringify([email.subject, email.html, email.text]))
    .digest("hex");

  const { sent, failed, skipped, error } = await sendEmails(
    recipients.map((recipient) => ({
      to: recipient.email,
      subject: email.subject,
      html: email.html,
      text: email.text,
      tag: CLIENT_EMAIL_TAGS[kind],
      idempotencyKey: `${sendId.slice(0, 64)}:${recipient.userId}:${content}`,
    }))
  );

  return report(sent, failed, skipped, error);
}
