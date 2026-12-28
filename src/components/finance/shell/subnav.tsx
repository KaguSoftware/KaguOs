"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Briefcase,
  FileSignature,
  FileText,
  Handshake,
  Plus,
  Settings,
} from "lucide-react";
import { TabStrip } from "@/components/ui/tab-strip";
import { ActionSheet } from "@/components/ui/sheet";
import { usePendingPush } from "@/components/shell/route-progress";
import { menuItemClass } from "@/components/messages/action-menu";
import { isTouchDevice } from "@/lib/use-touch";
import { useScrollFade } from "@/lib/use-scroll-fade";
import { usePopoverSide } from "@/lib/use-popover-side";
import { cn } from "@/lib/utils";

/**
 * Finance navigation: five places, not ten tabs.
 *
 * Ten equal-weight tabs answered "where can I go?" with a wall and never said
 * where to start. So the screens are grouped by the question you bring to them
 * (Apple's "simplicity, not minimalism": the common path first, the rest one
 * level deeper):
 *
 *   Overview      what's the state of the money, and what needs me?
 *   Transactions  what actually moved?
 *   Money in      who owes us, who's paying, what's coming?
 *   Money out     what are we paying for?
 *   Reports       the period's numbers, partners, tax reserve
 *
 * Inside an area, its screens are a quiet pill row, visually subordinate to the
 * area strip. Settings is a gear at the end: you visit it rarely, and a tab
 * would give it equal weight with the things you check daily. Creating
 * anything starts from ONE "New" menu instead of a button on every page.
 */

type Area = "overview" | "transactions" | "in" | "out" | "reports" | "settings";

type Sub = { href: string; label: string; match?: string[] };

const AREAS: { key: Exclude<Area, "settings">; label: string; href: string }[] = [
  { key: "overview", label: "Overview", href: "/finance" },
  { key: "transactions", label: "Transactions", href: "/finance/transactions" },
  { key: "in", label: "Money in", href: "/finance/invoices" },
  { key: "out", label: "Money out", href: "/finance/expenses" },
  { key: "reports", label: "Reports", href: "/finance/reports" },
];

const SUBS: Partial<Record<Area, Sub[]>> = {
  in: [
    { href: "/finance/invoices", label: "Invoices" },
    { href: "/finance/clients", label: "Clients" },
    { href: "/finance/projects", label: "Projects" },
    { href: "/finance/pipeline", label: "Pipeline" },
    { href: "/finance/contracts", label: "Contracts" },
  ],
  out: [
    { href: "/finance/expenses", label: "Expenses & subscriptions" },
    { href: "/finance/payouts", label: "Payouts" },
    { href: "/finance/inbox", label: "To confirm" },
  ],
  reports: [
    { href: "/finance/reports", label: "Reports" },
    { href: "/finance/partners", label: "Partners" },
  ],
  settings: [
    { href: "/finance/settings", label: "General" },
    { href: "/finance/settings/accounts", label: "Accounts" },
    { href: "/finance/settings/categories", label: "Categories" },
  ],
};

const PREFIX: [string, Area][] = [
  ["/finance/transactions", "transactions"],
  ["/finance/invoices", "in"],
  ["/finance/clients", "in"],
  ["/finance/projects", "in"],
  ["/finance/pipeline", "in"],
  ["/finance/contracts", "in"],
  ["/finance/expenses", "out"],
  ["/finance/payouts", "out"],
  ["/finance/inbox", "out"],
  ["/finance/reports", "reports"],
  ["/finance/partners", "reports"],
  ["/finance/settings", "settings"],
];

function under(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

function areaFor(pathname: string): Area {
  return PREFIX.find(([p]) => under(pathname, p))?.[1] ?? "overview";
}

/** The most specific sub whose href the path sits under. */
function activeSub(pathname: string, subs: Sub[]): string | null {
  let best: string | null = null;
  for (const s of subs) {
    if (under(pathname, s.href) && (best === null || s.href.length > best.length)) best = s.href;
  }
  return best;
}

const NEW_ITEMS = [
  { href: "/finance/transactions/new", label: "Transaction", hint: "Money that moved", icon: ArrowDownLeft },
  { href: "/finance/invoices/new", label: "Invoice", hint: "Bill a client", icon: FileText },
  { href: "/finance/expenses/recurring/new", label: "Subscription", hint: "A recurring cost", icon: ArrowUpRight },
  { href: "/finance/pipeline/new", label: "Deal", hint: "Work you might win", icon: Handshake },
  { href: "/finance/projects/new", label: "Project", hint: "Track a contract", icon: Briefcase },
  { href: "/finance/contracts/new", label: "Contract", hint: "An agreement and its PDF", icon: FileSignature },
] as const;

export function FinanceSubnav({ pendingCount }: { pendingCount: number }) {
  const pathname = usePathname();
  const push = usePendingPush();
  const area = areaFor(pathname);
  const subs = SUBS[area];
  const current = subs ? activeSub(pathname, subs) : null;
  const subsRef = useScrollFade<HTMLElement>(current);

  return (
    <div className="mb-6 space-y-3">
      {/* One divider under the whole row (tabs + actions), not just the tabs:
          TabStrip's own margin and border would leave New hanging below it. */}
      <div className="flex items-end gap-2 border-b border-line">
        <TabStrip
          className="mb-0 min-w-0 flex-1 border-b-0"
          tabs={AREAS.map((a) => ({
            key: a.key,
            // The count lives on the area that holds the inbox, so it's visible
            // from anywhere without making the inbox itself a top-level place.
            label: a.key === "out" && pendingCount > 0 ? `${a.label} · ${pendingCount}` : a.label,
          }))}
          // Settings has no tab; nothing is underlined while you're in it.
          active={(area === "settings" ? "" : area) as Exclude<Area, "settings">}
          onSelect={(key) => push(AREAS.find((a) => a.key === key)!.href)}
          ariaLabel="Finance areas"
        />
        <div className="flex shrink-0 items-center gap-1 pb-1">
          <NewMenu />
          <Link
            href="/finance/settings"
            aria-label="Finance settings"
            title="Settings"
            aria-current={area === "settings" ? "page" : undefined}
            className={cn(
              "chrome pressable relative grid size-8 place-items-center rounded-full text-faint transition-colors duration-150 after:absolute after:-inset-1.5 after:content-[''] hover:bg-raised hover:text-ink",
              area === "settings" && "bg-raised text-ink"
            )}
          >
            <Settings className="size-4" aria-hidden />
          </Link>
        </div>
      </div>

      {subs && (
        <nav
          ref={subsRef}
          aria-label="In this area"
          className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto px-1 data-[overflow]:[mask-image:linear-gradient(to_right,transparent,black_1.25rem,black_calc(100%-1.25rem),transparent)]"
        >
          {subs.map((s) => {
            const on = current === s.href;
            const badge = s.href === "/finance/inbox" && pendingCount > 0 ? pendingCount : null;
            return (
              <Link
                key={s.href}
                href={s.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "chrome pressable inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[calc(13px*var(--text-scale,1))] transition-colors duration-150",
                  on ? "bg-raised font-medium text-ink" : "text-muted hover:bg-raised/60 hover:text-ink"
                )}
              >
                {s.label}
                {badge !== null && (
                  <span className="min-w-5 rounded-full bg-primary px-1.5 text-center font-mono text-[calc(11px*var(--text-scale,1))] tabular-nums text-bg">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

/**
 * The one place anything in Finance is created. A popover on desktop, anchored
 * to the button (origin-top-right, so it grows out of what you pressed); an
 * ActionSheet on touch, where a floating menu is the wrong shape.
 */
function NewMenu() {
  const push = usePendingPush();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const side = usePopoverSide(rootRef, open, 280);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (isTouchDevice() ? setSheet(true) : setOpen(!open))}
        aria-haspopup="menu"
        aria-expanded={open}
        className="chrome pressable inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 max-sm:w-8 max-sm:justify-center max-sm:px-0 text-[calc(13px*var(--text-scale,1))] font-medium text-bg transition-opacity duration-150 hover:opacity-90"
      >
        <Plus className="size-4" aria-hidden />
        {/* Icon only on a narrow phone: the word cost the area tabs their room. */}
        <span className="max-sm:sr-only">New</span>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Create"
          className={cn(
            "absolute right-0 z-20 w-60 animate-pop-in rounded-md border border-line bg-raised/90 p-1 shadow-lg shadow-black/40 backdrop-blur-md",
            side === "top" ? "bottom-full mb-1 origin-bottom-right" : "top-full mt-1 origin-top-right"
          )}
        >
          {NEW_ITEMS.map(({ href, label, hint, icon: Icon }) => (
            <button
              key={href}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                push(href);
              }}
              className={cn(menuItemClass, "gap-2.5 py-2")}
            >
              <Icon className="size-4 shrink-0 text-faint" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-ink">{label}</span>
                <span className="block text-[calc(11px*var(--text-scale,1))] text-faint">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <ActionSheet
        open={sheet}
        onClose={() => setSheet(false)}
        actions={NEW_ITEMS.map(({ href, label, icon: Icon }) => ({
          label: `New ${label.toLowerCase()}`,
          icon: <Icon />,
          onSelect: () => push(href),
        }))}
      />
    </div>
  );
}
