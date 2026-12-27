import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { ItemRow } from "@/components/agreed/item-row";
import { OpenMeetingButton } from "@/components/agreed/meeting-view";
import { buttonClasses } from "@/lib/utils";
import { requireTeam } from "@/lib/agreed/access";
import { getItems, getMeetings, getPeople, getProjects } from "@/lib/agreed/data";
import { isLate, weeklyFor } from "@/lib/agreed/logic";
import { addDays, formatDate, todayInIstanbul } from "@/lib/utils";

export const metadata: Metadata = { title: "Weekly call" };

const T13 = "text-[calc(13px*var(--text-scale,1))]";

export default async function WeeklyPage() {
  const ctx = await requireTeam();
  const today = todayInIstanbul();
  const since = addDays(today, -7);
  const [people, items, meetings, projects] = await Promise.all([
    getPeople(ctx),
    // A day of margin: done_at is a moment, `since` an Istanbul date.
    getItems(ctx.supabase, { doneSince: `${addDays(since, -1)}T00:00:00Z` }),
    getMeetings(ctx.supabase),
    getProjects(ctx.supabase),
  ]);
  const live = meetings.find((m) => !m.closed_at && m.held_on === today);
  const projectNames = Object.fromEntries(projects.owned.map((p) => [p.id, p.name]));

  return (
    <>
      <PageHeader
        title="Weekly call"
        description={`Promised for ${formatDate(addDays(since, 1))} to ${formatDate(today)}, and what is next.`}
        action={
          live ? (
            <Link href={`/agreed/meetings/${live.id}`} className={buttonClasses("primary", "md")}>
              Go to the open meeting
            </Link>
          ) : (
            <OpenMeetingButton people={people.map((p) => p.id)} title={`Weekly call, ${formatDate(today)}`} />
          )
        }
      />
      <div className="space-y-8">
        {people.map((p) => {
          const { promised, next } = weeklyFor(p.id, items, since, today);
          const done = promised.filter((i) => i.done_at).length;
          const late = promised.filter((i) => isLate(i, today)).length;
          return (
            <section key={p.id} aria-labelledby={`w-${p.id}`}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2
                  id={`w-${p.id}`}
                  className="text-[calc(18px*var(--text-scale,1))] font-semibold"
                  style={{ color: p.color }}
                >
                  {p.name.split(" ")[0]}
                </h2>
                {promised.length > 0 && (
                  <Badge tone={done === promised.length ? "green" : "neutral"}>
                    {done} of {promised.length} done
                  </Badge>
                )}
                {late > 0 && <Badge tone="danger">{late} late</Badge>}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Column title="Said they would finish" empty="Nothing was due.">
                  {promised.map((i) => (
                    <ItemRow
                      key={i.id}
                      item={i}
                      me={ctx.userId}
                      people={people}
                      today={today}
                      showOwner={false}
                      projectName={i.project_id ? projectNames[i.project_id] : undefined}
                    />
                  ))}
                </Column>
                <Column title="Next" empty="Nothing planned yet.">
                  {next.map((i) => (
                    <ItemRow
                      key={i.id}
                      item={i}
                      me={ctx.userId}
                      people={people}
                      today={today}
                      showOwner={false}
                      projectName={i.project_id ? projectNames[i.project_id] : undefined}
                    />
                  ))}
                </Column>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function Column({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <div className="min-w-0">
      <h3 className={`mb-1.5 text-muted ${T13}`}>{title}</h3>
      {children.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">{children}</ul>
      ) : (
        <p className={`rounded-lg border border-line px-4 py-3 text-faint ${T13}`}>{empty}</p>
      )}
    </div>
  );
}
