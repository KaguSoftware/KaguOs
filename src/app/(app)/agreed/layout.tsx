import type { Metadata } from "next";
import { requireTeam } from "@/lib/agreed/access";
import { AgreedSubnav } from "@/components/agreed/subnav";
import { LiveRefresh } from "@/components/shell/live-refresh";

export const metadata: Metadata = { title: { default: "Agreed", template: "%s · Agreed" } };

/** Private to `team_members`: everyone else gets a 404 (lib/agreed/access.ts).
    Pages check again themselves, since a layout doesn't re-run on every
    navigation. */
export default async function AgreedLayout({ children }: { children: React.ReactNode }) {
  await requireTeam();
  return (
    <>
      <LiveRefresh
        tables={[
          "team_items",
          "team_decisions",
          "team_meetings",
          "team_polls",
          "team_poll_votes",
          "team_projects",
        ]}
      />
      <AgreedSubnav />
      {children}
    </>
  );
}
