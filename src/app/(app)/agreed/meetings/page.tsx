import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { MeetingsList } from "@/components/agreed/lists";
import { OpenMeetingButton } from "@/components/agreed/meeting-view";
import { requireTeam } from "@/lib/agreed/access";
import { getDecisions, getItems, getMeetings, getPeople } from "@/lib/agreed/data";

export const metadata: Metadata = { title: "Meetings" };

export default async function MeetingsPage() {
  const ctx = await requireTeam();
  const [people, meetings, decisions, items] = await Promise.all([
    getPeople(ctx),
    getMeetings(ctx.supabase),
    getDecisions(ctx.supabase),
    getItems(ctx.supabase),
  ]);
  const summaries = meetings.map((m) => {
    const d = decisions.filter((x) => x.meeting_id === m.id);
    const i = items.filter((x) => x.meeting_id === m.id);
    return {
      ...m,
      decisions: d.length,
      items: i.length,
      // Searching finds a meeting by what was said in it, not only its title.
      haystack: [m.title, m.notes, ...d.map((x) => `${x.body} ${x.reason ?? ""}`), ...i.map((x) => x.title)]
        .filter(Boolean)
        .join("\n"),
    };
  });
  return (
    <>
      <PageHeader
        title="Meetings"
        description="Open one when the call starts. Past ones stay here."
        phoneDescription={false}
        action={<OpenMeetingButton people={people.map((p) => p.id)} />}
      />
      <MeetingsList meetings={summaries} />
    </>
  );
}
