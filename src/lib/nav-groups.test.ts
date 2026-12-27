import { describe, expect, it } from "vitest";
import {
  HIDDEN_NAV,
  fallbackTitle,
  groupForPath,
  moreItems,
  parseLastSections,
  phoneTabs,
  serializeLastSections,
  switchGroupForPath,
  visibleNav,
} from "@/lib/nav-groups";

const admin = { sections: [], isAdmin: true, showcase: false } as const;
const debugAndChat = { sections: ["debug", "chat"], isAdmin: false, showcase: false } as const;
const showcase = { sections: [], isAdmin: false, showcase: true } as const;

const summary = (tabs: ReturnType<typeof phoneTabs>) =>
  tabs.map((t) => ({ key: t.key, label: t.label, href: t.href }));

/** The grouping rules are tested with nothing hidden; HIDDEN_NAV has its own test. */
const NONE: ReadonlySet<string> = new Set();

describe("phoneTabs", () => {
  it("hides HIDDEN_NAV sections from the tabs by default", () => {
    const tabs = phoneTabs(admin);
    const hrefs = tabs.flatMap((t) => t.items.map((i) => i.href));
    for (const href of HIDDEN_NAV) expect(hrefs).not.toContain(href);
    expect(tabs.map((t) => t.key)).not.toContain("messages");
  });

  it("gives an admin all five tabs, groups opening their first section", () => {
    expect(summary(phoneTabs(admin, {}, NONE))).toEqual([
      { key: "home", label: "Home", href: "/" },
      { key: "build", label: "Build", href: "/work" },
      { key: "messages", label: "Messages", href: "/messages" },
      { key: "business", label: "Business", href: "/management/finance" },
      { key: "more", label: "More", href: "/more" },
    ]);
    const build = phoneTabs(admin, {}, NONE).find((t) => t.key === "build")!;
    expect(build.items.map((i) => i.label)).toEqual(["Work", "Debug", "Testing"]);
    expect(build.accent).toBe("work");
  });

  it("turns a one-section group into that section and drops empty groups", () => {
    const tabs = phoneTabs(debugAndChat, {}, NONE);
    expect(summary(tabs)).toEqual([
      { key: "home", label: "Home", href: "/" },
      { key: "build", label: "Debug", href: "/debug" },
      { key: "messages", label: "Messages", href: "/messages" },
      { key: "more", label: "More", href: "/more" },
    ]);
    expect(tabs[1].accent).toBe("debug");
    expect(tabs[1].items).toHaveLength(1);
  });

  it("shows every group in showcase mode", () => {
    expect(phoneTabs(showcase, {}, NONE).map((t) => t.label)).toEqual([
      "Home",
      "Build",
      "Messages",
      "Business",
      "More",
    ]);
  });

  it("never exceeds five tabs", () => {
    expect(phoneTabs(admin, {}, NONE).length).toBeLessThanOrEqual(5);
  });

  it("opens the remembered section, and its accent, when it is still visible", () => {
    const tabs = phoneTabs(admin, { build: "/testing", business: "/comms" }, NONE);
    const build = tabs.find((t) => t.key === "build")!;
    const business = tabs.find((t) => t.key === "business")!;
    expect(build.href).toBe("/testing");
    expect(build.accent).toBe("testing");
    expect(business.href).toBe("/comms");
  });

  it("ignores a remembered section the person can no longer see", () => {
    const member = { sections: ["work", "debug"], isAdmin: false, showcase: false } as const;
    const build = phoneTabs(member, { build: "/testing" }, NONE).find((t) => t.key === "build")!;
    expect(build.href).toBe("/work");
  });
});

describe("moreItems", () => {
  it("lists Assistant, Learn and Admin for an admin", () => {
    expect(moreItems(admin).map((i) => i.label)).toEqual(["Calendar", "Assistant", "Learn", "Admin"]);
  });
  it("lists only Urgent for a member without Learn", () => {
    expect(moreItems(debugAndChat).map((i) => i.label)).toEqual(["Calendar", "Urgent"]);
  });
  it("lists Urgent and Learn in showcase", () => {
    expect(moreItems(showcase).map((i) => i.label)).toEqual(["Calendar", "Urgent", "Learn"]);
  });
});

describe("routes", () => {
  it("maps paths to their tab", () => {
    expect(groupForPath("/")).toBe("home");
    expect(groupForPath("/debug/123")).toBe("build");
    expect(groupForPath("/management/contracts/9")).toBe("business");
    expect(groupForPath("/messages/abc")).toBe("messages");
    expect(groupForPath("/learn/1")).toBe("more");
    expect(groupForPath("/account")).toBe("more");
    expect(groupForPath("/workshop")).toBe("more");
  });

  it("finds the switch group and section for a path", () => {
    expect(switchGroupForPath("/management/contracts")).toEqual({
      group: "business",
      href: "/management/finance",
    });
    expect(switchGroupForPath("/testing")).toEqual({ group: "build", href: "/testing" });
    expect(switchGroupForPath("/messages")).toBeNull();
  });

  it("derives a fallback title from the route", () => {
    expect(fallbackTitle("/")).toBe("Home");
    expect(fallbackTitle("/work/projects/1")).toBe("Work");
    expect(fallbackTitle("/assistant/chats")).toBe("Assistant");
    expect(fallbackTitle("/more")).toBe("More");
    expect(fallbackTitle("/nowhere")).toBe("Kagu");
  });
});

describe("last-used cookie", () => {
  it("round-trips", () => {
    const last = { build: "/debug", business: "/marketing" };
    expect(parseLastSections(serializeLastSections(last))).toEqual(last);
  });
  it("drops hrefs that do not belong to the group", () => {
    expect(parseLastSections("build:/comms|business:/evil|x:/work")).toEqual({});
    expect(parseLastSections(undefined)).toEqual({});
  });
});

describe("visibleNav", () => {
  it("keeps the sidebar's filter", () => {
    expect(visibleNav(debugAndChat).map((i) => i.label)).toEqual([
      "Dashboard",
      "Calendar",
      "Debug",
      "Messages",
      "Video",
    ]);
    expect(visibleNav(admin)).toHaveLength(11);
  });
});

describe("Finance nav item (fin_members only)", () => {
  it("is hidden from admins and showcase unless they are fin members", () => {
    expect(visibleNav(admin).some((i) => i.href === "/finance")).toBe(false);
    expect(visibleNav(showcase).some((i) => i.href === "/finance")).toBe(false);
    expect(visibleNav({ ...showcase, finance: true }).some((i) => i.href === "/finance")).toBe(false);
  });

  it("shows for a fin member regardless of sections, and joins the Business tab", () => {
    const member = { sections: [], isAdmin: false, showcase: false, finance: true } as const;
    expect(visibleNav(member).map((i) => i.href)).toEqual(["/", "/calendar", "/finance", "/video"]);
    const tabs = phoneTabs(member, {}, NONE);
    expect(tabs.map((t) => t.label)).toEqual(["Home", "Finance", "More"]);
    expect(groupForPath("/finance/transactions")).toBe("business");
  });
});

describe("Agreed nav item (team_members only)", () => {
  const inTeam = { ...admin, team: true } as const;
  it("is hidden from admins and showcase unless they are in the team", () => {
    expect(visibleNav(admin).some((i) => i.href === "/agreed")).toBe(false);
    expect(visibleNav({ ...showcase, team: true }).some((i) => i.href === "/agreed")).toBe(false);
    expect(visibleNav(inTeam).some((i) => i.href === "/agreed")).toBe(true);
  });
  it("has its own tab while there is room, and moves to More when there isn't", () => {
    expect(phoneTabs(inTeam).map((t) => t.key)).toContain("agreed");
    expect(moreItems(inTeam).map((i) => i.href)).not.toContain("/agreed");
    const full = phoneTabs(inTeam, {}, NONE);
    expect(full).toHaveLength(5);
    expect(full.map((t) => t.key)).not.toContain("agreed");
    expect(moreItems(inTeam, NONE).map((i) => i.href)).toContain("/agreed");
  });
  it("owns its paths", () => {
    expect(groupForPath("/agreed/meetings/1")).toBe("agreed");
    expect(groupForPath("/calendar")).toBe("more");
  });
});
