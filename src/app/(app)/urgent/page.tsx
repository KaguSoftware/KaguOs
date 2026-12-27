import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { SendUrgentForm } from "@/components/assistant/send-urgent-form";
import { UrgentAlertsList } from "@/components/assistant/urgent-lists";
import { isAssistantOwner, recentAlerts } from "@/lib/assistant/urgent";
import { getSessionContext } from "@/lib/data/session";

export const metadata: Metadata = { title: "Urgent" };
export const dynamic = "force-dynamic";

/**
 * Any Kagu team member: send Majed an urgent push. Clients never reach this
 * (the (app) layout sends them away), and the database refuses them anyway.
 */
export default async function UrgentPage() {
  const ctx = await getSessionContext();
  // A demo session shows neither the owner's page nor real alerts.
  const owner = ctx.showcase ? false : await isAssistantOwner();
  if (owner) redirect("/assistant/urgent");

  const alerts = owner === null || ctx.showcase ? [] : await recentAlerts(10);
  const me = ctx.profile.full_name ?? "You";

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Urgent" description="For things that can't wait. It buzzes Majed's phone." />
      {owner === null ? (
        <p className="text-[calc(13px*var(--text-scale,1))] text-amber">Urgent alerts aren&rsquo;t set up yet.</p>
      ) : (
        <div className="space-y-8">
          <SendUrgentForm />
          <section aria-labelledby="sent">
            <h2 id="sent" className="mb-3 text-[calc(18px*var(--text-scale,1))] font-semibold text-ink">Alerts you sent</h2>
            <UrgentAlertsList alerts={alerts} names={{ [ctx.userId]: me }} />
          </section>
        </div>
      )}
    </div>
  );
}
