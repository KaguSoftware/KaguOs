import { describe, expect, it } from "vitest";
import {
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

describe("phoneTabs", () => {
  it("gives an admin all five tabs, groups opening their first section", () => {
    expect(summary(phoneTabs(admin))).toEqual([
      { key: "home", label: "Home", href: "/" },
      { key: "build", label: "Build", href: "/work" },
      { key: "messages", label: "Messages", href: "/messages" },
      { key: "business", label: "Business", href: "/management/finance" },
      { key: "more", label: "More", href: "/more" },
    ]);
    const build = phoneTabs(admin).find((t) => t.key === "build")!;
    expect(build.items.map((i) => i.label)).toEqual(["Work", "Debug", "Testing"]);
    expect(build.accent).toBe("work");
  });

  it("turns a one-section group into that section and drops empty groups", () => {
    const tabs = phoneTabs(debugAndChat);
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
    expect(phoneTabs(showcase).map((t) => t.label)).toEqual([
      "Home",
      "Build",
      "Messages",
      "Business",
      "More",
    ]);
  });

  it("never exceeds five tabs", () => {
    expect(phoneTabs(admin).length).toBeLessThanOrEqual(5);
  });

  it("opens the remembered section, and its accent, when it is still visible", () => {
    const tabs = phoneTabs(admin, { build: "/testing", business: "/comms" });
    const build = tabs.find((t) => t.key === "build")!;
    const business = tabs.find((t) => t.key === "business")!;
    expect(build.href).toBe("/testing");
    expect(build.accent).toBe("testing");
    expect(business.href).toBe("/comms");
  });

  it("ignores a remembered section the person can no longer see", () => {
    const member = { sections: ["work", "debug"], isAdmin: false, showcase: false } as const;
    const build = phoneTabs(member, { build: "/testing" }).find((t) => t.key === "build")!;
    expect(build.href).toBe("/work");
  });
});

describe("moreItems", () => {
  it("lists Assistant, Learn and Admin for an admin", () => {
    expect(moreItems(admin).map((i) => i.label)).toEqual(["Assistant", "Learn", "Admin"]);
  });
  it("lists only Urgent for a member without Learn", () => {
    expect(moreItems(debugAndChat).map((i) => i.label)).toEqual(["Urgent"]);
  });
  it("lists Urgent and Learn in showcase", () => {
    expect(moreItems(showcase).map((i) => i.label)).toEqual(["Urgent", "Learn"]);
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
      "Debug",
      "Messages",
    ]);
    expect(visibleNav(admin)).toHaveLength(9);
  });
});
