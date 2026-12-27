"use client";

import { usePathname } from "next/navigation";
import { TabStrip } from "@/components/ui/tab-strip";
import { usePendingPush } from "@/components/shell/route-progress";

const TABS = [
  { key: "/agreed", label: "My page" },
  { key: "/agreed/weekly", label: "Weekly call" },
  { key: "/agreed/meetings", label: "Meetings" },
  { key: "/agreed/decisions", label: "Decisions" },
  { key: "/agreed/projects", label: "Projects" },
] as const;

export function AgreedSubnav() {
  const pathname = usePathname();
  const push = usePendingPush();
  // Inside one meeting the screen is the call: the back chevron leads out, and
  // the strip would only take a row away from it.
  if (/^\/agreed\/meetings\/./.test(pathname)) return null;
  const active =
    TABS.slice(1).find((t) => pathname === t.key || pathname.startsWith(t.key + "/"))?.key ?? "/agreed";
  return (
    <TabStrip
      className="mb-6"
      tabs={TABS.map((t) => ({ key: t.key, label: t.label }))}
      active={active}
      onSelect={(key) => push(key)}
      ariaLabel="Agreed"
    />
  );
}
