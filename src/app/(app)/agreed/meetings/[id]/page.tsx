import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { MeetingView } from "@/components/agreed/meeting-view";
import { requireTeam } from "@/lib/agreed/access";
import { getDecisions, getItems, getMeeting, getPeople, getPolls } from "@/lib/agreed/data";
import { formatDate, todayInIstanbul } from "@/lib/utils";
import type { TeamDecision } from "@/lib/agreed/types";

export const metadata: Metadata = { title: "Meeting" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, requireTeam()]);
  if (!UUID.test(id)) notFound();
  const [meeting, people, decisions, items, polls] = await Promise.all([
    getMeeting(ctx.supabase, id),
    getPeople(ctx),
    // All of them: what replaced a decision here may live in a later meeting.
    getDecisions(ctx.supabase),
    getItems(ctx.supabase, { meetingId: id }),
    getPolls(ctx.supabase, { meetingId: id }),
  ]);
  if (!meeting) notFound();

  const here = decisions
    .filter((d) => d.meeting_id === id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const byId = new Map(decisions.map((d) => [d.id, d]));
  const replacements: Record<string, TeamDecision> = {};
  for (const d of decisions) if (d.replaces_id) replacements[d.replaces_id] = d;
  const replaced: Record<string, TeamDecision> = {};
  for (const d of here) {
    const old = d.replaces_id ? byId.get(d.replaces_id) : undefined;
    if (old) replaced[d.id] = old;
  }

  return (
    <>
      <PageHeader
        text
        title={meeting.title}
        back="/agreed/meetings"
        description={`${formatDate(meeting.held_on)}${meeting.closed_at ? "" : " · Open now"}`}
      />
      <MeetingView
        meeting={meeting}
        decisions={here}
        replacements={replacements}
        replaced={replaced}
        items={[...items].sort((a, b) => a.created_at.localeCompare(b.created_at))}
        polls={polls}
        people={people}
        me={ctx.userId}
        today={todayInIstanbul()}
      />
    </>
  );
}
