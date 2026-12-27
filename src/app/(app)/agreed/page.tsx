import { CircleCheck } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Composer } from "@/components/agreed/composer";
import { DecisionRow } from "@/components/agreed/decision-row";
import { ItemSection, SectionTitle } from "@/components/agreed/item-row";
import { MarkSeen } from "@/components/agreed/mark-seen";
import { PollCard } from "@/components/agreed/poll-card";
import { requireTeam } from "@/lib/agreed/access";
import {
  getDecisions,
  getItems,
  getMeetings,
  getPeople,
  getPolls,
  getProjects,
  getSeenAt,
} from "@/lib/agreed/data";
import { byDue, isLate, needsMySettling, needsMyYes, replacedBy } from "@/lib/agreed/logic";
import { addDays, todayInIstanbul } from "@/lib/utils";

export default async function MyPage() {
  const ctx = await requireTeam();
  const db = ctx.supabase;
  const [people, items, decisions, meetings, polls, seenAt, projects] = await Promise.all([
    getPeople(ctx),
    getItems(db, { open: true }),
    getDecisions(db),
    getMeetings(db),
    getPolls(db, { open: true }),
    getSeenAt(ctx),
    getProjects(db),
  ]);
  const today = todayInIstanbul();
  const me = ctx.userId;

  const mine = items.filter((i) => i.owner_id === me).sort(byDue);
  const late = mine.filter((i) => isLate(i, today));
  // A new promise can already be late; it is still first of all a question.
  const answer = mine.filter((i) => needsMyYes(i, me) && !isLate(i, today));
  const rest = mine.filter((i) => !isLate(i, today) && !needsMyYes(i, me));
  const settle = items.filter((i) => needsMySettling(i, me)).sort(byDue);
  const given = items.filter((i) => i.given_by === me && i.owner_id !== me && !needsMySettling(i, me)).sort(byDue);
  const votes = polls.filter((p) => !p.votes.some((v) => v.user_id === me));

  // First visit: the last week, rather than everything ever decided.
  const newer = replacedBy(decisions);
  const since = seenAt ?? `${addDays(today, -7)}T00:00:00Z`;
  const fresh = decisions.filter((d) => d.created_at > since && d.created_by !== me);
  const meetingOf = new Map(meetings.map((m) => [m.id, m]));
  const byId = new Map(decisions.map((d) => [d.id, d]));
  const projectNames = Object.fromEntries(projects.owned.map((p) => [p.id, p.name]));
  const row = { me, people, today, projectNames };

  return (
    <>
      <MarkSeen />
      <PageHeader title="Agreed" description="What you owe, what is late, and what was decided." phoneDescription={false} />
      <div className="space-y-8">
        <ItemSection title="Late" items={late} showOwner={false} {...row} />
        <ItemSection title="Waiting for your yes" items={answer} showOwner={false} {...row} />
        <ItemSection title="Someone asks for another date" items={settle} {...row} />
        {votes.length > 0 && (
          <section>
            <SectionTitle count={votes.length}>Your vote is missing</SectionTitle>
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {votes.map((p) => (
                <PollCard key={p.id} poll={p} me={me} people={people} />
              ))}
            </ul>
          </section>
        )}
        <ItemSection title={late.length + answer.length > 0 ? "Also yours" : "You owe"} items={rest} showOwner={false} {...row}>
          {mine.length === 0 && (
            <div className="rounded-lg border border-line bg-surface">
              <EmptyState icon={CircleCheck} title="You owe nothing right now" />
            </div>
          )}
        </ItemSection>
        <section>
          <SectionTitle count={fresh.length || undefined}>Decided since you last looked</SectionTitle>
          {fresh.length > 0 ? (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {fresh.map((d) => {
                const meeting = d.meeting_id ? meetingOf.get(d.meeting_id) : undefined;
                return (
                  <DecisionRow
                    key={d.id}
                    decision={d}
                    replacedBy={newer.get(d.id)}
                    replaces={d.replaces_id ? byId.get(d.replaces_id) : undefined}
                    meeting={meeting}
                    meetingOpen={!!meeting && !meeting.closed_at}
                    me={me}
                    isNew
                  />
                );
              })}
            </ul>
          ) : (
            <p className="text-[calc(14px*var(--text-scale,1))] text-faint">Nothing new.</p>
          )}
        </section>
        <ItemSection title="You gave others" items={given} {...row} />
        <section>
          <SectionTitle>Hand something out</SectionTitle>
          <Composer meetingId={null} people={people} me={me} today={today} kinds={["todo", "vote"]} />
        </section>
      </div>
    </>
  );
}
