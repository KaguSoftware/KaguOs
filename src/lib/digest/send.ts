import "server-only";
import { isReviewAccount } from "@/lib/data/session";
import { rowsOrThrow } from "@/lib/data/query";
import { digestFor, lastWeek, shortDay, type Digest, type DigestAccess } from "@/lib/digest/logic";
import { getDigestRows } from "@/lib/digest/data";
import { absoluteUrl } from "@/lib/email/config";
import { renderEmail, type EmailBlock } from "@/lib/email/layout";
import { sendEmails } from "@/lib/email/send";
import { sendPush } from "@/lib/push";
import { createServiceClient } from "@/lib/supabase/service";
import { reportEmails } from "@/lib/system/checks";
import type { Section } from "@/lib/types";

const PAGE = "/digest";
const UNIQUE_VIOLATION = "23505";

/** Everyone at Kagu and what each may open, by the database's own rules. */
async function getPeople(db: ReturnType<typeof createServiceClient>) {
  const [profiles, sections, team, finance] = await Promise.all([
    rowsOrThrow<{ id: string; email: string; is_admin: boolean }>(
      db.from("profiles").select("id, email, is_admin").eq("kind", "member"),
      "digest people"
    ),
    rowsOrThrow<{ user_id: string; section: Section }>(
      db.from("section_memberships").select("user_id, section"),
      "digest sections"
    ),
    rowsOrThrow<{ user_id: string }>(db.from("team_members").select("user_id"), "digest team_members"),
    rowsOrThrow<{ user_id: string }>(db.from("fin_members").select("user_id"), "digest fin_members"),
  ]);
  const inSection = (id: string, section: Section) => sections.some((m) => m.user_id === id && m.section === section);
  return profiles
    .filter((p) => !isReviewAccount(p.email))
    .map((p) => {
      const access: DigestAccess = {
        debug: p.is_admin || inSection(p.id, "debug"),
        work: p.is_admin || inSection(p.id, "work"),
        team: team.some((m) => m.user_id === p.id),
        finance: finance.some((m) => m.user_id === p.id),
      };
      return { id: p.id, email: p.email, access };
    });
}

export function digestEmail(digest: Digest, week: { from: string; to: string }) {
  const blocks: EmailBlock[] = digest.sections.flatMap((s): EmailBlock[] => [
    { kind: "paragraph", text: s.title },
    {
      kind: "list",
      items: [
        ...s.lines.map((l) => (l.note ? `${l.text} (${l.note})` : l.text)),
        ...(s.more > 0 ? [`and ${s.more} more`] : []),
      ],
    },
  ]);
  return {
    subject: digest.headline,
    ...renderEmail({
      locale: "en",
      preheader: `${shortDay(week.from)} to ${shortDay(week.to)}`,
      heading: digest.headline,
      blocks,
      cta: { label: "Open it in KaguOS", href: absoluteUrl(PAGE) },
      footer: "Sent by KaguOS to the team every Monday. It lists only what you can already open.",
    }),
  };
}

/**
 * Last week's digest to everyone at Kagu: bell, phone and email. Once a week,
 * however often it is called. Returns how many people got one, or null when this
 * week's has already gone out.
 */
export async function sendWeeklyDigest(today: string): Promise<number | null> {
  const db = createServiceClient();
  const week = lastWeek(today);
  const [people, rows] = await Promise.all([
    getPeople(db),
    getDigestRows(db, { debug: true, work: true, team: true, finance: true }, week, today),
  ]);

  // Claimed after the reads, so a read that fails can be tried again, and before
  // anything leaves, so two runs at once cannot both send.
  const { error: claim } = await db.from("weekly_digests").insert({ week_start: week.from });
  if (claim?.code === UNIQUE_VIOLATION) return null;
  if (claim) throw new Error(`weekly_digests: ${claim.message}`);

  const digests = people
    .map((p) => ({ ...p, digest: digestFor(rows, p, today) }))
    .filter((p) => p.digest.sections.length > 0); // Nothing to say, nothing sent.
  if (digests.length === 0) return 0;

  const { error } = await db.from("notifications").insert(
    digests.map((p) => ({ recipient_id: p.id, kind: "weekly_digest", title: p.digest.headline, href: PAGE }))
  );
  if (error) console.error("[digest] bell not saved:", error.message);
  await Promise.all(digests.map((p) => sendPush([p.id], { title: p.digest.headline, url: PAGE })));
  await reportEmails(
    await sendEmails(
      digests.map((p) => ({
        ...digestEmail(p.digest, week),
        to: p.email,
        tag: "weekly_digest",
        idempotencyKey: `digest:${week.from}:${p.id}`,
      }))
    )
  );
  return digests.length;
}
