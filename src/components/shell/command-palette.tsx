"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Bug,
  CalendarDays,
  Clapperboard,
  Contact,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  Handshake,
  Landmark,
  LayoutDashboard,
  Lightbulb,
  Loader2,
  Megaphone,
  Newspaper,
  Plus,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { searchContent, type SearchHit } from "@/lib/actions/search";
import type { Section } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDialogFocus } from "@/lib/use-dialog-focus";
import { useEscape } from "@/lib/use-popover-dismiss";
import { useScrollLock } from "@/lib/use-scroll-lock";
import { isTouchDevice, useIsTouch } from "@/lib/use-touch";
import { RiseText } from "@/components/ui/rise-text";
import { useNavPending } from "@/components/shell/route-progress";
import {
  accentForPath,
  accentMix,
  accentVar,
  type AccentKey,
} from "@/lib/section-accent";

type Command = {
  id: string;
  label: string;
  hint?: string;
  href: string;
  icon: LucideIcon;
  section?: Section;
  adminOnly?: boolean;
  /** Finance v2 members only (not section/admin based). */
  financeOnly?: true;
  /** Agreed: team_members only. */
  teamOnly?: true;
  /** A "New …" command: needs write access to its section, not just sight of it. */
  write?: true;
  keywords?: string;
};

// A row in the palette: either a nav action or a piece of content (task/idea/…).
type Item = {
  key: string;
  label: string;
  sub?: string;
  href: string;
  icon: LucideIcon;
  typeLabel?: string; // e.g. "task", "project" — shown for content hits
  /**
   * Where this row LANDS you, as a colour. Derived from the href rather than
   * declared per command, so content hits — a task, a contact — are covered by
   * the same line, and a row can never claim a section its link doesn't go to.
   */
  accent?: AccentKey;
};

const HIT_ICON: Record<SearchHit["type"], LucideIcon> = {
  task: Bug,
  project: FolderKanban,
  idea: Lightbulb,
  contact: Users,
  sprint: GraduationCap,
};

const HIT_TYPE_LABEL: Record<SearchHit["type"], string> = {
  task: "task",
  project: "project",
  idea: "idea",
  contact: "contact",
  sprint: "sprint",
};

const ALL: Command[] = [
  { id: "dashboard", label: "Dashboard", href: "/", icon: LayoutDashboard, keywords: "home" },
  { id: "work", label: "Work", hint: "Projects & ideas", href: "/work", icon: FolderKanban, section: "work" },
  { id: "work-new-project", label: "New project", href: "/work/projects/new", icon: Plus, write: true, section: "work", keywords: "create add" },
  { id: "work-new-idea", label: "New idea", href: "/work/ideas/new", icon: Plus, write: true, section: "work", keywords: "create add" },
  { id: "learn", label: "Learn", hint: "Sprints & progress", href: "/learn", icon: GraduationCap, section: "learn" },
  // Management is hidden (HIDDEN_NAV): its contracts live in Finance now, and
  // its old ledger is copied into Finance. The old pages still open by URL.
  { id: "agreed", label: "Agreed", hint: "What you owe and what was decided", href: "/agreed", icon: Handshake, teamOnly: true, keywords: "todo to-do task decision promise my page" },
  { id: "agreed-meetings", label: "Meetings", hint: "Open one or read a past one", href: "/agreed/meetings", icon: Handshake, teamOnly: true, keywords: "call meeting notes recap" },
  { id: "agreed-decisions", label: "Decisions", href: "/agreed/decisions", icon: Handshake, teamOnly: true, keywords: "decided agreed why" },
  { id: "agreed-weekly", label: "Weekly call", href: "/agreed/weekly", icon: Handshake, teamOnly: true, keywords: "week standup call review" },
  { id: "calendar", label: "Calendar", hint: "Everything with a date", href: "/calendar", icon: CalendarDays, keywords: "month week dates deadlines due" },
  { id: "digest", label: "Weekly digest", hint: "What got done, what's late", href: "/digest", icon: Newspaper, keywords: "summary last week report" },
  { id: "finance", label: "Finance", hint: "Cash, invoices & reports", href: "/finance", icon: Wallet, financeOnly: true, keywords: "money cash ledger invoice management" },
  { id: "fin-new-txn", label: "New transaction", href: "/finance/transactions/new", icon: Plus, financeOnly: true, keywords: "create add expense income money" },
  { id: "fin-contracts", label: "Contracts", hint: "Agreements and PDFs", href: "/finance/contracts", icon: Landmark, financeOnly: true, keywords: "contract agreement pdf management" },
  { id: "fin-new-contract", label: "New contract", href: "/finance/contracts/new", icon: Plus, financeOnly: true, keywords: "create add agreement" },
  { id: "fin-inbox", label: "Finance inbox", hint: "Recurring items to confirm", href: "/finance/inbox", icon: Wallet, financeOnly: true, keywords: "pending recurring confirm" },
  { id: "debug", label: "Debug", hint: "Claim-a-task board", href: "/debug", icon: Bug, section: "debug" },
  { id: "debug-new", label: "New task", href: "/debug/new", icon: Plus, write: true, section: "debug", keywords: "create add bug" },
  { id: "testing", label: "Testing", hint: "What works, what doesn't", href: "/testing", icon: FlaskConical, section: "testing", keywords: "qa check test checklist" },
  { id: "marketing", label: "Marketing", hint: "Clients, posts & budget", href: "/marketing", icon: Megaphone, section: "marketing", keywords: "video creative client" },
  { id: "mkt-clients", label: "Clients", hint: "Every client account", href: "/marketing?tab=clients", icon: Megaphone, section: "marketing", keywords: "agency account" },
  { id: "mkt-schedule", label: "Post schedule", hint: "What's going out", href: "/marketing?tab=schedule", icon: Megaphone, section: "marketing", keywords: "marketing calendar shoot film" },
  { id: "mkt-new-post", label: "New post", href: "/marketing/new-post", icon: Plus, write: true, section: "marketing", keywords: "create add video creative shoot" },
  { id: "mkt-new-client", label: "New client", href: "/marketing/clients/new", icon: Plus, write: true, section: "marketing", keywords: "create add account" },
  { id: "mkt-new-campaign", label: "New campaign", href: "/marketing/new-campaign", icon: Plus, write: true, section: "marketing", keywords: "create add" },
  { id: "comms", label: "Comms", hint: "Leads & clients", href: "/comms", icon: Contact, section: "comms", keywords: "crm contacts" },
  { id: "comms-new", label: "New contact", href: "/comms/new", icon: Plus, write: true, section: "comms", keywords: "create add lead client" },
  { id: "video", label: "Video", hint: "Kagu Video: stories, ads, lecture videos", href: "/video", icon: Clapperboard, keywords: "kagu video studio lecture learn render reel" },
  { id: "admin", label: "Admin", hint: "Users & access", href: "/admin", icon: ShieldCheck, adminOnly: true, keywords: "team users" },
  { id: "system", label: "System checks", hint: "Backups, deploys & emails", href: "/admin/system", icon: ShieldCheck, adminOnly: true, keywords: "status alerts failure backup health" },
  { id: "account", label: "Account settings", href: "/account", icon: ShieldCheck, keywords: "profile name color password" },
];

export function CommandPalette({
  sections,
  writeSections,
  isAdmin,
  showcase,
  finance = false,
  team = false,
}: {
  sections: Section[];
  /** Sections you can CHANGE, not just see — gates the "New …" commands. */
  writeSections: Section[];
  isAdmin: boolean;
  showcase: boolean;
  /** In fin_members: unlocks the Finance commands. */
  finance?: boolean;
  /** In team_members: unlocks the Agreed commands. */
  team?: boolean;
}) {
  const router = useRouter();
  const touch = useIsTouch();
  // The palette closes on a pick and the old screen stays up until the new
  // one is ready; the shell's progress bar covers the wait.
  const [navigating, startNavigation] = useTransition();
  useNavPending(navigating);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [content, setContent] = useState<SearchHit[] | null>(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  // Keyboard-only: nudge the list's own scrollTop so the row is visible.
  // Never scrollIntoView — it scrolls every ancestor (the iOS viewport too)
  // and would also fire on hover and plain re-renders.
  const revealRow = (key: string | undefined) => {
    const ul = listRef.current;
    if (!ul || !key) return;
    const row = document.getElementById(`${listId}-${key}`);
    if (!row) return;
    const u = ul.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.top < u.top) ul.scrollTop -= u.top - r.top;
    else if (r.bottom > u.bottom) ul.scrollTop += r.bottom - u.bottom;
  };

  // The cached content belongs to exactly one data world (real vs showcase).
  // When showcase mode flips, drop the cache DURING RENDER so real rows loaded
  // before entering showcase can never surface in a client demo (and demo rows
  // never linger after exiting). The next open refetches, and searchContent is
  // showcase-filtered server-side.
  const [seenShowcase, setSeenShowcase] = useState(showcase);
  if (seenShowcase !== showcase) {
    setSeenShowcase(showcase);
    setContent(null);
  }

  const available = useMemo(
    () =>
      ALL.filter((c) => {
        if (c.financeOnly) return finance && !showcase;
        if (c.teamOnly) return team && !showcase;
        if (c.adminOnly) return isAdmin;
        // A "New …" command that lands on a form the user can't submit is worse
        // than a missing one, so those need the write tier (0053).
        if (c.section && c.write)
          return isAdmin || writeSections.includes(c.section);
        if (c.section) return isAdmin || sections.includes(c.section);
        return true;
      }),
    [sections, writeSections, isAdmin, finance, team, showcase]
  );

  // Nav actions as unified Items (always shown).
  const actionItems = useMemo<Item[]>(
    () =>
      available.map((c) => ({
        key: `cmd:${c.id}`,
        label: c.label,
        sub: c.hint,
        href: c.href,
        icon: c.icon,
        accent: accentForPath(c.href) ?? undefined,
      })),
    [available]
  );

  const q = query.trim().toLowerCase();

  const actionResults = useMemo<Item[]>(() => {
    if (!q) return actionItems;
    return available
      .filter((c) =>
        `${c.label} ${c.hint ?? ""} ${c.keywords ?? ""}`.toLowerCase().includes(q)
      )
      .map((c) => ({
        key: `cmd:${c.id}`,
        label: c.label,
        sub: c.hint,
        href: c.href,
        icon: c.icon,
        accent: accentForPath(c.href) ?? undefined,
      }));
  }, [q, available, actionItems]);

  // Content hits only appear once you type — an empty palette stays a clean list
  // of actions, not every task/contact in the company.
  const contentResults = useMemo<Item[]>(() => {
    if (!q || !content) return [];
    return content
      .filter(
        (h) =>
          h.label.toLowerCase().includes(q) ||
          (h.sub?.toLowerCase().includes(q) ?? false)
      )
      .slice(0, 50) // keep the list snappy; typing more narrows it
      .map((h) => ({
        key: `${h.type}:${h.id}`,
        label: h.label,
        sub: h.sub,
        href: h.href,
        icon: HIT_ICON[h.type],
        typeLabel: HIT_TYPE_LABEL[h.type],
        accent: accentForPath(h.href) ?? undefined,
      }));
  }, [q, content]);

  const results = useMemo(
    () => [...actionResults, ...contentResults],
    [actionResults, contentResults]
  );

  // Opening is an EVENT, not an effect: everything that has to happen when the
  // palette opens (a fresh query, the first row highlighted, the content load,
  // focus) happens right here, in the handler of the key press or tap that
  // opened it. No frame is painted with the last session's query, and there's
  // no setState-in-an-effect pass.
  //
  // Focus is taken synchronously inside that handler, after flushSync has
  // mounted the input: iOS only raises the keyboard for a focus() made inside
  // the user's own tap, never one from an effect or a frame later. On touch it
  // is taken ONLY when this really is a tap (transient user activation), so an
  // open that didn't come from a finger never pops the keyboard by itself.
  function show() {
    flushSync(() => {
      setQuery("");
      setActive(0);
      setOpen(true);
    });
    const fromUser =
      !isTouchDevice() || navigator.userActivation?.isActive !== false;
    if (fromUser) inputRef.current?.focus({ preventScroll: true });
    // Load searchable content once (first open), then reuse it for the session.
    // One wave of small queries; every keystroke after filters it in-memory.
    if (content === null && !loadingContent) {
      setLoadingContent(true);
      searchContent()
        .then((hits) => setContent(hits))
        .catch(() => setContent([])) // fail soft — actions still work
        .finally(() => setLoadingContent(false));
    }
  }

  // The listeners below are bound once; they reach the current `show` and
  // `open` through this ref, synced after every render (not during it).
  const latest = useRef({ show, open });
  useLayoutEffect(() => {
    latest.current = { show, open };
  });

  // Global ⌘K / Ctrl+K toggle, plus a custom event so a click target (the
  // sidebar's search button, the phone's Search row and nav-bar button) can
  // open it too. Those dispatch it from their click handlers, so `show` still
  // runs inside the tap.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (latest.current.open) setOpen(false);
        else latest.current.show();
      }
    }
    function onOpen() {
      latest.current.show();
    }
    document.addEventListener("keydown", onKey);
    window.addEventListener("open-command-palette", onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("open-command-palette", onOpen);
    };
  }, []);

  // The phone view is a whole screen; the desktop card has a backdrop. Either
  // way the page behind must not scroll under it (and on iOS only a
  // position-fixed body lock holds).
  useScrollLock(open);
  useEscape(open, () => setOpen(false));
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, open);

  // Reset the highlight to the first hit whenever the query changes. During
  // render, not in an effect: an effect would paint one frame with the old
  // highlight still on a row that no longer matches what was typed.
  const [seenQuery, setSeenQuery] = useState(query);
  if (seenQuery !== query) {
    setSeenQuery(query);
    setActive(0);
  }

  function choose(item: Item | undefined) {
    if (!item) return;
    setOpen(false);
    startNavigation(() => router.push(item.href));
  }

  // Dragging the results puts the keyboard away, as in any iOS search: you've
  // stopped typing and started looking.
  function dismissKeyboard() {
    if (document.activeElement === inputRef.current) inputRef.current?.blur();
  }

  if (!open) return null;

  /*
   * Two shapes from one tree, split at md:
   * - md+: the ⌘K spotlight card, exactly as before.
   * - Phone: a full-screen search view. A rounded field and a Cancel button at
   *   the top (under the status bar), results as 48px rows filling the rest,
   *   padded at the bottom for the home indicator and, while it's up, the
   *   keyboard (`--kb`, use-keyboard-inset.ts). Cancel is the visible way
   *   out; there's no backdrop left to tap.
   * Keyboard hints (esc) are hidden on touch, where there's no Escape key.
   */
  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      data-no-ring
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 outline-none px-4 pt-[max(1rem,min(12vh,12dvh))] max-md:items-stretch max-md:bg-bg max-md:p-0"
      onMouseDown={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-lg animate-overlay-in overflow-hidden rounded-2xl border border-line-strong bg-raised shadow-2xl shadow-black/50 max-md:flex max-md:max-w-none max-md:flex-col max-md:rounded-none max-md:border-0 max-md:bg-bg max-md:pl-[env(safe-area-inset-left)] max-md:pr-[env(safe-area-inset-right)] max-md:shadow-none"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5 max-md:shrink-0 max-md:gap-1 max-md:border-b-0 max-md:pb-2 max-md:pe-1 max-md:ps-4 max-md:pt-[calc(env(safe-area-inset-top)+0.5rem)]">
          <label className="flex min-w-0 flex-1 items-center gap-2.5 max-md:h-11 max-md:rounded-xl max-md:bg-raised max-md:px-3">
            <Search className="size-4 shrink-0 text-faint" aria-hidden />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  const next = Math.min(results.length - 1, active + 1);
                  setActive(next);
                  revealRow(results[next]?.key);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = Math.max(0, active - 1);
                  setActive(next);
                  revealRow(results[next]?.key);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  choose(results[active]);
                }
              }}
              placeholder={
                touch
                  ? "Search pages, tasks, people"
                  : "Jump to a page, or search tasks, projects, people…"
              }
              aria-label="Search"
              role="combobox"
              aria-expanded={results.length > 0}
              aria-controls={results.length > 0 ? listId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={
                results[active] ? `${listId}-${results[active].key}` : undefined
              }
              // The phone keyboard's return key opens the highlighted row.
              enterKeyHint="go"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              data-no-ring
              className="h-12 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none max-md:h-full touch:text-base"
            />
            {loadingContent && (
              <Loader2 className="size-3.5 shrink-0 animate-spin text-faint" aria-hidden />
            )}
          </label>
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 font-mono text-[calc(10px*var(--text-scale,1))] text-faint sm:block touch:hidden">
            esc
          </kbd>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="chrome pressable h-11 shrink-0 rounded-md px-3 text-[calc(16px*var(--text-scale,1))] text-ink md:hidden"
          >
            Cancel
          </button>
        </div>

        {results.length === 0 ? (
          <p className="px-4 py-8 text-center text-[calc(13px*var(--text-scale,1))] text-faint max-md:text-[calc(15px*var(--text-scale,1))]">
            {q && loadingContent ? "Searching…" : `Nothing matches “${query}”.`}
          </p>
        ) : (
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Results"
            onTouchMove={dismissKeyboard}
            className="max-h-[min(20rem,50dvh)] overflow-y-auto py-1.5 max-md:max-h-none max-md:min-h-0 max-md:flex-1 max-md:overscroll-contain max-md:pb-[calc(var(--kb,0px)+var(--kb-safe,env(safe-area-inset-bottom))+0.5rem)]"
          >
            {results.map((item, i) => {
              const Icon = item.icon;
              // Commands are fixed words (DESIGN.md's casing rule); content
              // hits — a task, a contact — are user-written and keep case.
              const command = item.key.startsWith("cmd:");
              const labelClass = cn(
                "truncate text-ink",
                command
                  ? "text-[calc(12px*var(--text-scale,1))] font-medium uppercase tracking-wide max-md:text-[calc(13px*var(--text-scale,1))]"
                  : "text-sm max-md:text-[calc(15px*var(--text-scale,1))]"
              );
              return (
                <li key={item.key} role="presentation">
                  {/* Only the HIGHLIGHTED row takes a colour, and it takes the
                      colour of where it goes. Colouring every icon would turn
                      a list you read top-to-bottom into a swatch chart; this
                      way the accent previews the destination instead. */}
                  <button
                    type="button"
                    id={`${listId}-${item.key}`}
                    role="option"
                    aria-selected={i === active}
                    tabIndex={-1}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(item)}
                    className={cn(
                      "chrome pressable relative flex w-full items-center gap-3 overflow-hidden px-3.5 py-2 text-start transition-colors duration-75",
                      "max-md:min-h-12 max-md:px-4 md:touch:min-h-11 touch:active:bg-surface",
                      i !== active && "hover:bg-surface"
                    )}
                  >
                    {/* The highlight draws in from the left as the selection
                        moves — the rails' selected-row gesture. Mounting it
                        on the active row is the trigger. On touch it is a
                        static fill: there the first row is "active" on every
                        open and keystroke, so it would replay constantly. */}
                    {i === active && (
                      <span
                        aria-hidden
                        className={cn(
                          "pointer-events-none absolute inset-0 origin-left",
                          !touch && "motion-safe:animate-[wipe-x_220ms_var(--ease-mac)_both]",
                          !item.accent && "bg-primary/10"
                        )}
                        style={
                          item.accent
                            ? { backgroundColor: accentMix(item.accent, 14) }
                            : undefined
                        }
                      />
                    )}
                    <Icon
                      className={cn(
                        "relative size-4 shrink-0 max-md:size-4.5",
                        i === active && !item.accent && "text-primary-dim",
                        i !== active && "text-faint"
                      )}
                      style={
                        i === active && item.accent
                          ? { color: accentVar(item.accent) }
                          : undefined
                      }
                      aria-hidden
                    />
                    {/* Rows rise in turn as the palette opens (and as new
                        matches arrive while typing — rows that stay, keep).
                        Desktop only: on a phone the list re-renders under
                        every keystroke, and type replaying there is noise. */}
                    {touch ? (
                      <span className={cn("relative block min-w-0", labelClass)}>
                        {item.label}
                      </span>
                    ) : (
                      <RiseText
                        delay={Math.min(i, 8) * 25}
                        duration={450}
                        className="relative min-w-0"
                        innerClassName={labelClass}
                      >
                        {item.label}
                      </RiseText>
                    )}
                    {item.sub && (
                      <span className="relative truncate text-xs text-faint">· {item.sub}</span>
                    )}
                    {item.typeLabel && (
                      <span className="relative ms-auto shrink-0 rounded border border-line px-1.5 py-px text-[calc(10px*var(--text-scale,1))] uppercase tracking-wide text-faint">
                        {item.typeLabel}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
