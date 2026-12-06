import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { AssistantTabs } from "@/components/assistant/tabs";
import { requireAssistantPage } from "@/lib/assistant/access";
import { getBrainState } from "@/lib/assistant/server";

export const metadata: Metadata = { title: "Assistant" };

/** Admins only: everyone else gets a 404 (requireAssistantPage). */
export default async function AssistantLayout({ children }: { children: React.ReactNode }) {
  await requireAssistantPage();
  const state = await getBrainState();
  const isOwner = state.online && state.status.role === "owner";
  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title="Assistant" />
      <AssistantTabs pending={state.online ? state.status.pendingDrafts : null} isOwner={isOwner} />
      {children}
    </div>
  );
}
