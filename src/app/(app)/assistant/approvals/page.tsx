import { Inbox } from "lucide-react";
import { DraftCard } from "@/components/assistant/draft-card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAssistantPage } from "@/lib/assistant/access";
import { getBrainState } from "@/lib/assistant/server";
import type { Draft } from "@/lib/assistant/brain-api";

export const dynamic = "force-dynamic";

/** Every draft waiting for Majed's OK, then the latest decided ones. Owner only (the brain enforces it too). */
export default async function ApprovalsPage() {
  await requireAssistantPage();
  const state = await getBrainState();
  if (!state.online) return <p className="text-[calc(13px*var(--text-scale,1))] text-amber">{state.message}</p>;
  if (state.status.role !== "owner") return <p className="text-[calc(15px*var(--text-scale,1))] text-muted">Only Majed can see and decide on drafts.</p>;

  let drafts: Draft[];
  try {
    drafts = await state.brain.drafts();
  } catch {
    return <p className="text-[calc(13px*var(--text-scale,1))] text-amber">Couldn&rsquo;t load the drafts. Try again.</p>;
  }
  const newestFirst = (a: Draft, b: Draft) => b.createdAt.localeCompare(a.createdAt);
  const pending = drafts.filter((d) => d.status === "pending").sort(newestFirst);
  const decided = drafts.filter((d) => d.status !== "pending").sort(newestFirst).slice(0, 20);

  return (
    <div className="space-y-8">
      <section aria-labelledby="waiting">
        <h2 id="waiting" className="mb-3 text-[calc(18px*var(--text-scale,1))] font-semibold text-ink">
          Waiting for you
        </h2>
        {pending.length === 0 ? (
          <EmptyState icon={Inbox} title="Nothing to approve" hint="Drafts the assistant writes (emails, events, Kagu OS changes) wait here for your OK." />
        ) : (
          <div className="space-y-3">
            {pending.map((d) => (
              <DraftCard key={`${d.id}-${d.payloadHash}`} draft={d} canDecide />
            ))}
          </div>
        )}
      </section>
      {decided.length > 0 && (
        <section aria-labelledby="decided">
          <h2 id="decided" className="mb-3 text-[calc(18px*var(--text-scale,1))] font-semibold text-ink">
            Recently decided
          </h2>
          <div className="space-y-3">
            {decided.map((d) => (
              <DraftCard key={`${d.id}-${d.status}`} draft={d} canDecide={false} compact />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
