import type { Metadata } from "next";
import { AssistantOpenLine } from "@/components/assistant/open-line";
import { AssistantHeader, AssistantTabs } from "@/components/assistant/tabs";
import { requireAssistantPage } from "@/lib/assistant/access";
import { getBrainView } from "@/lib/assistant/server";

export const metadata: Metadata = { title: "Assistant" };

/** Approving waits up to 60s for the Mac, then reads the draft back (approveDraft). */
export const maxDuration = 120;

/** Admins only: everyone else gets a 404 (requireAssistantPage). The Mac is asked but not waited for. */
export default async function AssistantLayout({ children }: { children: React.ReactNode }) {
  await requireAssistantPage();
  return (
    <div className="mx-auto w-full max-w-3xl">
      <AssistantOpenLine />
      <AssistantHeader />
      <AssistantTabs view={getBrainView()} />
      {children}
    </div>
  );
}
