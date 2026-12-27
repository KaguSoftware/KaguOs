import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { DecisionsList } from "@/components/agreed/lists";
import { requireTeam } from "@/lib/agreed/access";
import { getDecisions, getMeetings } from "@/lib/agreed/data";

export const metadata: Metadata = { title: "Decisions" };

export default async function DecisionsPage() {
  const ctx = await requireTeam();
  const [decisions, meetings] = await Promise.all([getDecisions(ctx.supabase), getMeetings(ctx.supabase)]);
  return (
    <>
      <PageHeader title="Decisions" description="Everything we decided. A replaced one stays, crossed out." phoneDescription={false} />
      <DecisionsList
        decisions={decisions}
        meetings={Object.fromEntries(
          meetings.map((m) => [m.id, { id: m.id, title: m.title, open: !m.closed_at }])
        )}
        me={ctx.userId}
      />
    </>
  );
}
