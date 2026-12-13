import { SendUrgentForm } from "@/components/assistant/send-urgent-form";
import { UrgentAlertsList, UrgentMarksList } from "@/components/assistant/urgent-lists";
import { requireAssistantPage } from "@/lib/assistant/access";
import { isAssistantOwner, recentAlerts, urgentMarks } from "@/lib/assistant/urgent";
import { getMembersMap } from "@/lib/data/members";

export const dynamic = "force-dynamic";

/**
 * Majed: what he marked as urgent and every urgent push that reached him.
 * Another admin: send Majed an urgent push, and see the ones they sent.
 */
export default async function AssistantUrgentPage() {
  const ctx = await requireAssistantPage();
  const owner = await isAssistantOwner();
  if (owner === null) return <p className="text-[calc(13px*var(--text-scale,1))] text-amber">Urgent alerts aren&rsquo;t set up yet: the database migration hasn&rsquo;t been applied.</p>;

  const [marks, alerts, members] = await Promise.all([
    owner ? urgentMarks() : Promise.resolve([]),
    recentAlerts(),
    getMembersMap(ctx.supabase),
  ]);
  const names = Object.fromEntries(Object.entries(members).map(([id, m]) => [id, m.name]));

  return (
    <div className="space-y-8">
      {owner ? (
        <section aria-labelledby="marked">
          <h2 id="marked" className="mb-1 text-[calc(18px*var(--text-scale,1))] font-semibold text-ink">Marked urgent</h2>
          <p className="mb-3 text-[calc(13px*var(--text-scale,1))] text-faint">When someone else changes one of these, your phone buzzes.</p>
          <UrgentMarksList marks={marks} />
        </section>
      ) : (
        <section aria-labelledby="send">
          <h2 id="send" className="mb-3 text-[calc(18px*var(--text-scale,1))] font-semibold text-ink">Send Majed an urgent alert</h2>
          <SendUrgentForm />
        </section>
      )}
      <section aria-labelledby="alerts">
        <h2 id="alerts" className="mb-3 text-[calc(18px*var(--text-scale,1))] font-semibold text-ink">{owner ? "Urgent pushes" : "Alerts you sent"}</h2>
        <UrgentAlertsList alerts={alerts} names={names} />
      </section>
    </div>
  );
}
