"use client";

import { useCallback, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { TabStrip } from "@/components/ui/tab-strip";

export type TabPanel = {
  key: string;
  label: string;
  /** In-page header action for this tab (PageHeader `action`). Optional. */
  action?: React.ReactNode;
  /** This tab's own verbs (PageHeader `actions`): the phone's nav bar, and
      the desktop header's action slot. Pass `NavAction`s. Optional. */
  actions?: React.ReactNode;
  /** Pre-rendered (usually server) content for this tab. */
  content: React.ReactNode;
};

/**
 * Client-side tab switcher that owns the page header. Panels — and their
 * per-tab header actions — are rendered up front (on the server) and passed
 * in; switching is pure local state, so it's instant with no navigation or
 * refetch. The URL reflects the active tab (`?tab=…`) for refresh / deep-links,
 * but changing tabs never hits the router.
 *
 * The first tab's key is the default and omits the query param. Other query
 * params on the page (e.g. the Work filters, `p_*` / `i_*`) are left alone.
 */
export function TabbedPanels({
  title,
  description,
  panels,
  ariaLabel,
  text,
  back,
  phoneTitle,
  phoneDescription,
}: {
  title: string;
  /** User-written title — keep its case (see PageHeader). */
  text?: boolean;
  description?: string;
  panels: TabPanel[];
  ariaLabel: string;
  /** Href of the parent screen: the phone nav bar's back chevron (PageHeader
      `back`). */
  back?: string;
  /** Phone nav bar only: shown there instead of `title` (PageHeader
      `phoneTitle`), e.g. the plain section name "Work" for "Kagu Work". */
  phoneTitle?: string;
  /** Phone, inside the team shell: `false` hides the description, a string
      replaces it (PageHeader `phoneDescription`). */
  phoneDescription?: string | false;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const defaultKey = panels[0]?.key;

  const raw = params.get("tab");
  const initial = panels.some((p) => p.key === raw) ? (raw as string) : defaultKey;
  const [active, setActive] = useState<string>(initial);
  // A link to another tab of the page you're already on (the command palette's
  // "Clients") changes the URL without remounting this.
  const [seenTab, setSeenTab] = useState(raw);
  if (seenTab !== raw) {
    setSeenTab(raw);
    setActive(initial);
  }

  const select = useCallback(
    (key: string) => {
      setActive(key);
      // Only `tab` changes; every other param (the Work filters' `p_*` /
      // `i_*`) stays. Built from the live URL rather than the `params`
      // snapshot, the same way the filters' own restore reads it.
      const next = new URLSearchParams(window.location.search);
      if (key === defaultKey) next.delete("tab");
      else next.set("tab", key);
      const query = next.toString();
      window.history.replaceState(null, "", `${pathname}${query ? `?${query}` : ""}`);
    },
    [pathname, defaultKey]
  );

  const activePanel = panels.find((p) => p.key === active) ?? panels[0];

  return (
    <>
      <PageHeader
        title={title}
        text={text}
        description={description}
        back={back}
        phoneTitle={phoneTitle}
        phoneDescription={phoneDescription}
        action={activePanel?.action}
        actions={activePanel?.actions}
      />

      <TabStrip
        tabs={panels}
        active={active}
        onSelect={select}
        ariaLabel={ariaLabel}
      />

      {/* Every panel stays mounted (their client state survives a switch).
          Switching just toggles `hidden`: instant, no fade, so it reads as a
          native segmented control rather than a page load. */}
      {panels.map((tab) => (
        <div
          key={tab.key}
          role="tabpanel"
          hidden={tab.key !== active}
        >
          {tab.content}
        </div>
      ))}
    </>
  );
}
