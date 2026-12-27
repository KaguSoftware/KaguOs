import {
  BellRing,
  Bot,
  Briefcase,
  Bug,
  CalendarDays,
  Clapperboard,
  Contact as ContactIcon,
  Ellipsis,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  Hammer,
  Handshake,
  Landmark,
  LayoutDashboard,
  Megaphone,
  MessagesSquare,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { AccentKey } from "@/lib/section-accent";
import type { Section } from "@/lib/types";

/**
 * The app's destinations, defined ONCE, and the two shapes they're drawn in:
 * the desktop sidebar (a flat list, components/shell/sidebar.tsx) and the
 * phone tab bar (five jobs, components/shell/tab-bar.tsx).
 *
 * Pure data and pure functions, no React and no "use client": the server-
 * rendered More page reads it as well as the shell, and the tab-picking rules
 * are unit-tested in nav-groups.test.ts.
 */

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  section?: Section;
  adminOnly?: boolean;
  /** Finance v2: shown ONLY to `fin_members`. Deliberately not a `section`:
      admins and showcase do not get it (docs/finance-v2/PLAN.md D2, D16). */
  financeOnly?: boolean;
  /** Agreed: shown ONLY to `team_members` (0100). Same rule as financeOnly. */
  teamOnly?: boolean;
  /** The selected-state colour. One hue per section, so the tab you're on is
      identifiable by colour alone, before you've read the label. The values
      live in globals.css; this is only the key — see lib/section-accent.ts. */
  accent: AccentKey;
};

export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, accent: "dashboard" },
  { href: "/agreed", label: "Agreed", icon: Handshake, accent: "agreed", teamOnly: true },
  // No section: the page only ever shows what the person can already open.
  { href: "/calendar", label: "Calendar", icon: CalendarDays, accent: "calendar" },
  { href: "/work", label: "Work", icon: FolderKanban, section: "work", accent: "work" },
  { href: "/learn", label: "Learn", icon: GraduationCap, section: "learn", accent: "learn" },
  {
    href: "/management/finance",
    label: "Management",
    icon: Landmark,
    section: "management",
    accent: "management",
  },
  {
    href: "/finance",
    label: "Finance",
    icon: Wallet,
    accent: "management",
    financeOnly: true,
  },
  { href: "/debug", label: "Debug", icon: Bug, section: "debug", accent: "debug" },
  {
    href: "/testing",
    label: "Testing",
    icon: FlaskConical,
    section: "testing",
    accent: "testing",
  },
  // Chat has its own gate (0052) — the same audience the presence panel shows.
  {
    href: "/messages",
    label: "Messages",
    icon: MessagesSquare,
    section: "chat",
    accent: "messages",
  },
  {
    href: "/marketing",
    label: "Marketing",
    icon: Megaphone,
    section: "marketing",
    accent: "marketing",
  },
  { href: "/comms", label: "Comms", icon: ContactIcon, section: "comms", accent: "comms" },
  // No section: the whole team sees it. Kagu Video runs on each person's own
  // computer (the helper), so there's nothing here to gate.
  { href: "/video", label: "Video", icon: Clapperboard, accent: "video" },
];

/** Admin is gated, so it lives outside NAV — but the rail, the phone's More
    page and the tab bar all render it, so it's defined once here. */
export const ADMIN_ITEM: NavItem = {
  href: "/admin",
  label: "Admin",
  icon: ShieldCheck,
  accent: "admin",
};

/** The assistant panel (majed-assistant). Admins only, like Admin; the pages
    404 for everyone else (lib/assistant/access.ts). */
export const ASSISTANT_ITEM: NavItem = {
  href: "/assistant",
  label: "Assistant",
  icon: Bot,
  accent: "admin",
};

/** Send Majed an urgent push. For team members without admin; admins have it
    under Assistant. */
export const URGENT_ITEM: NavItem = {
  href: "/urgent",
  label: "Urgent",
  icon: BellRing,
  accent: "admin",
};

/** Is `href`'s section the one `pathname` is in? Matched on the first path
    segment, so /management/contracts lights up Management (whose href is
    /management/finance) and /workshop would never light up Work. */
export function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  const root = href.split("/").slice(0, 2).join("/");
  return pathname === href || pathname.startsWith(root + "/") || pathname === root;
}

/** What the access filter needs to know about the person. */
export type NavAccess = {
  sections: readonly Section[];
  isAdmin: boolean;
  showcase: boolean;
  /** Is this person in `fin_members`? Absent = no. */
  finance?: boolean;
  /** Is this person in `team_members`? Absent = no. */
  team?: boolean;
};

/**
 * THE access filter — the sidebar's, unchanged: an item with no section
 * (Dashboard) is always shown; admins and showcase see everything; everyone
 * else sees the sections they're a member of.
 */
export function visibleNav({ sections, isAdmin, showcase, finance = false, team = false }: NavAccess): NavItem[] {
  return NAV.filter((item) => {
    // Finance is its own gate: not section membership, not admin, not showcase.
    if (item.financeOnly) return finance && !showcase;
    if (item.teamOnly) return team && !showcase;
    return !item.section || isAdmin || showcase || sections.includes(item.section);
  });
}

/**
 * Sections hidden from every navigation surface (sidebar, phone tabs, section
 * switcher) while they're not in use. The routes and code stay; a direct link
 * still opens them. Remove an href here to bring it back.
 */
export const HIDDEN_NAV: ReadonlySet<string> = new Set([
  "/comms",
  "/marketing",
  "/messages",
  // Management (old ledger + contracts): the ledger is copied into Finance and
  // contracts moved to /finance/contracts (2026-12-16). Data stays in the DB.
  "/management/finance",
]);

/** The sections behind HIDDEN_NAV, for surfaces keyed by section (dashboard tiles). */
export const HIDDEN_SECTIONS: ReadonlySet<string> = new Set(
  NAV.filter((item) => HIDDEN_NAV.has(item.href) && item.section).map((item) => item.section as string)
);

// ---------------------------------------------------------------------------
// Phone tabs
// ---------------------------------------------------------------------------

export type GroupKey = "home" | "agreed" | "build" | "messages" | "business" | "more";

/** The groups whose last-used section is remembered (the ones with a switcher). */
export type SwitchGroupKey = "build" | "business";

export type NavGroup = {
  key: GroupKey;
  /** Shown when the group has 2+ visible sections. */
  label: string;
  icon: LucideIcon;
  /** NAV hrefs, in switcher order. */
  hrefs: string[];
};

/**
 * The twelve destinations grouped by job (spec §4). Home, Build, Messages and
 * Business are built from NAV; More is the rest — see moreItems().
 */
export const NAV_GROUPS: NavGroup[] = [
  { key: "home", label: "Home", icon: LayoutDashboard, hrefs: ["/"] },
  { key: "agreed", label: "Agreed", icon: Handshake, hrefs: ["/agreed"] },
  { key: "build", label: "Build", icon: Hammer, hrefs: ["/work", "/debug", "/testing"] },
  { key: "messages", label: "Messages", icon: MessagesSquare, hrefs: ["/messages"] },
  {
    key: "business",
    label: "Business",
    icon: Briefcase,
    hrefs: ["/management/finance", "/finance", "/marketing", "/comms"],
  },
];

/** The More tab. Not a section, so its colour is the neutral primary-dim. */
export const MORE_TAB = { key: "more" as const, label: "More", icon: Ellipsis, href: "/more" };

const MAX_TABS = 5;

/** Last-used section per switch group, as NAV hrefs. */
export type LastSections = Partial<Record<SwitchGroupKey, string>>;

export type PhoneTab = {
  key: GroupKey;
  label: string;
  icon: LucideIcon;
  /** Where tapping the tab goes: the remembered section, else the first one. */
  href: string;
  /** The visible sections inside it, in switcher order. Empty for More. */
  items: NavItem[];
  /** null for More, which belongs to no section. */
  accent: AccentKey | null;
};

/**
 * The phone's bottom tabs for this person, at most five.
 *
 * - A group with no visible section is dropped.
 * - A group with exactly one becomes that section: its label, icon, accent and
 *   href ("Debug", not "Build" with a one-item switcher).
 * - A group with several keeps its own name and icon, opens the last-used
 *   section (`last`, from the cookie) if that is still visible, and takes the
 *   accent of that section, which is also the one it lights up for.
 * - Agreed has a tab of its own while there is room (see the end).
 * - More is always last, and always present: Account and sign-out live there.
 */
export function phoneTabs(
  access: NavAccess,
  last: LastSections = {},
  hidden: ReadonlySet<string> = HIDDEN_NAV
): PhoneTab[] {
  const visible = visibleNav(access).filter((item) => !hidden.has(item.href));
  const tabs: PhoneTab[] = [];
  for (const group of NAV_GROUPS) {
    const items = group.hrefs
      .map((href) => visible.find((item) => item.href === href))
      .filter((item): item is NavItem => item !== undefined);
    if (items.length === 0) continue;
    if (items.length === 1 && group.key !== "home") {
      const [only] = items;
      tabs.push({
        key: group.key,
        label: only.label,
        icon: only.icon,
        href: only.href,
        items,
        accent: only.accent,
      });
      continue;
    }
    const remembered =
      group.key === "build" || group.key === "business"
        ? items.find((item) => item.href === last[group.key as SwitchGroupKey])
        : undefined;
    const target = remembered ?? items[0];
    tabs.push({
      key: group.key,
      label: group.label,
      icon: group.icon,
      href: target.href,
      items,
      accent: target.accent,
    });
  }
  tabs.push({ ...MORE_TAB, items: [], accent: null });
  // Five is the most a phone's bar can hold. If every group is on (Messages is
  // back), Agreed gives up its tab and is listed under More instead.
  return tabs.length > MAX_TABS ? tabs.filter((t) => t.key !== "agreed") : tabs;
}

/** The items the More page lists above Account: the assistant (admins) or
    Urgent (members), Learn if you can see it, then Admin (admins). */
export function moreItems(
  access: NavAccess,
  hidden: ReadonlySet<string> = HIDDEN_NAV
): NavItem[] {
  const visible = visibleNav(access);
  const learn = visible.find((item) => item.href === "/learn");
  const agreed = visible.find((item) => item.href === "/agreed");
  const calendar = visible.find((item) => item.href === "/calendar");
  const agreedHasTab = phoneTabs(access, {}, hidden).some((t) => t.key === "agreed");
  return [
    ...(agreed && !agreedHasTab ? [agreed] : []),
    ...(calendar ? [calendar] : []),
    access.isAdmin ? ASSISTANT_ITEM : URGENT_ITEM,
    ...(learn ? [learn] : []),
    ...(access.isAdmin ? [ADMIN_ITEM] : []),
  ];
}

/** Which tab `pathname` belongs to. Everything outside the four groups (More
    itself, Account, Learn, Admin, Assistant, Urgent) lights up More, the tab
    that holds "everything else". */
export function groupForPath(pathname: string): GroupKey {
  for (const group of NAV_GROUPS) {
    if (group.hrefs.some((href) => isActive(pathname, href))) return group.key;
  }
  return "more";
}

/** The NAV item (or More item) `pathname` is inside, if any. */
export function itemForPath(pathname: string): NavItem | undefined {
  return [...NAV, ASSISTANT_ITEM, URGENT_ITEM, ADMIN_ITEM].find((item) =>
    isActive(pathname, item.href)
  );
}

/**
 * The nav bar's title when the page renders no PageHeader (a loading state, an
 * error page): the destination's name, so the bar never reads "KaguOs" or
 * goes blank.
 */
export function fallbackTitle(pathname: string): string {
  if (pathname === "/") return "Home";
  if (isActive(pathname, "/more")) return "More";
  if (isActive(pathname, "/account")) return "Account";
  return itemForPath(pathname)?.label ?? "Kagu";
}

// ---------------------------------------------------------------------------
// The last-used cookie (name + max-age in lib/sidebar-pref.ts)
// ---------------------------------------------------------------------------

/**
 * `build:/debug|business:/comms` → { build: "/debug", business: "/comms" }.
 *
 * A cookie is attacker-controlled text, so only hrefs that belong to the named
 * group survive; anything else is dropped and the tab falls back to its first
 * section.
 */
export function parseLastSections(value: string | undefined): LastSections {
  const out: LastSections = {};
  if (!value) return out;
  for (const pair of value.split("|")) {
    const [key, href] = pair.split(":");
    if (key !== "build" && key !== "business") continue;
    const group = NAV_GROUPS.find((g) => g.key === key);
    if (group && href && group.hrefs.includes(href)) out[key] = href;
  }
  return out;
}

export function serializeLastSections(last: LastSections): string {
  return (Object.entries(last) as [SwitchGroupKey, string][])
    .filter(([, href]) => href)
    .map(([key, href]) => `${key}:${href}`)
    .join("|");
}

/** If `pathname` is inside a switch group's section, that group and the
    section's NAV href; otherwise null. */
export function switchGroupForPath(
  pathname: string
): { group: SwitchGroupKey; href: string } | null {
  for (const group of NAV_GROUPS) {
    if (group.key !== "build" && group.key !== "business") continue;
    const href = group.hrefs.find((h) => isActive(pathname, h));
    if (href) return { group: group.key, href };
  }
  return null;
}
