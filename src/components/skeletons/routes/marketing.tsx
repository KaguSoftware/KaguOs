import { ArrowLeft, ChevronRight, Link2 } from "lucide-react";
import {
  BadgeSkeleton,
  PanelSkeleton,
  ScreenHeaderSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  TabStripSkeleton,
  skeletonWidth,
} from "@/components/ui/skeletons";
import { useSkeletonBack } from "@/components/ui/skeleton-back";
import {
  CashflowChartSkeleton,
  CreateScreenSkeleton,
  FieldRowsSkeleton,
  FigureTile,
  T11,
  T13,
  byQueryTab,
  type FieldRow,
} from "@/components/skeletons/routes/management";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";

/*
 * /marketing: the section's TabbedPanels front door, a client's TabbedPanels
 * workspace, a post, and the create forms. Each shape mirrors the page named
 * beside it; keep them in step when the page's structure changes.
 *
 * Every "New …" verb in this section's headers is for writers only, so no
 * shape draws one (desktop: it sits beside a taller title block, so nothing
 * moves when it lands; phone: it's in the nav bar).
 */

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

/** PanelHeader with the section's quiet one-liner: under the title on a
    phone, at the trailing edge from md. The line is fixed copy. */
function NotedPanel({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <section aria-hidden className="min-w-0 rounded-lg border border-line bg-surface">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-3">
          <h2 className="min-w-0 text-sm font-semibold text-ink">{title}</h2>
          <div className={cn("min-w-0 text-faint", T13)}>
            <span className="md:hidden">{note}</span>
          </div>
        </div>
        <div className="shrink-0">
          <span className="text-xs text-faint max-md:hidden">{note}</span>
        </div>
      </header>
      {children}
    </section>
  );
}

/** ListCell (phone) with a subtitle of `lines` lines and a status pill. */
function PhoneClientCell({ i, lines }: { i: number; lines: 1 | 2 }) {
  return (
    <div className="chrome flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-2 text-start md:hidden">
      <span className="flex min-w-0 flex-1 flex-col">
        <SkeletonLine className="text-[calc(16px*var(--text-scale,1))]" width={skeletonWidth(i)} />
        <SkeletonLine className={T13} width={lines === 2 ? "w-full" : "w-44"} />
        {lines === 2 && <SkeletonLine className={T13} width="w-24" />}
      </span>
      <span className="flex shrink-0 items-center text-sm">
        <BadgeSkeleton width="w-10" />
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-faint rtl:-scale-x-100" />
    </div>
  );
}

/**
 * A client row (overview.tsx, client-list.tsx): a ListCell on a phone (the
 * overview's subtitle runs to two lines there), from md a line with its
 * mono figures and status pill.
 */
function ClientRows({ figures, phoneLines }: { figures: string[]; phoneLines: 1 | 2 }) {
  return (
    <ul className="divide-y divide-line">
      {[0, 1, 2].map((i) => (
        <li key={i}>
          <PhoneClientCell i={i} lines={phoneLines} />
          <div className="hidden flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 md:flex">
            <div className="min-w-0 flex-1">
              <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
              <SkeletonLine className="mt-0.5 text-xs" width="w-40" />
            </div>
            <div className="flex items-center gap-4 text-xs">
              {figures.map((label) => (
                <div key={label} className="text-right">
                  <SkeletonLine className="justify-end font-mono text-sm" width="w-8" />
                  <span className={cn("block text-faint", T11)}>{label}</span>
                </div>
              ))}
            </div>
            <BadgeSkeleton width="w-10" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** post-card.tsx: the title (and its pill), then the meta line. */
function PostCardSkeleton({ i, status = true }: { i: number; status?: boolean }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <SkeletonLine className="text-sm" width={skeletonWidth(i + 2)} />
        </div>
        {status && <BadgeSkeleton width="w-12" />}
      </div>
      <SkeletonLine className="text-xs" width="w-40" />
    </li>
  );
}

/** links-panel.tsx (its "Add link" is for writers only). */
function LinksSkeleton() {
  return (
    <PanelSkeleton title="Links">
      <ul aria-hidden className="divide-y divide-line">
        {[0, 1].map((i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-2.5">
            <Link2 className="size-3.5 shrink-0 text-faint" aria-hidden />
            <div className="flex min-w-0 flex-1 flex-col">
              <SkeletonLine className="text-sm touch:min-h-11" width={skeletonWidth(i + 4)} />
            </div>
          </li>
        ))}
      </ul>
    </PanelSkeleton>
  );
}

/** schedule.tsx: one panel per day, the date and its count in the header. */
function ScheduleBody({ client = true }: { client?: boolean }) {
  return (
    <div aria-hidden className="space-y-5">
      {[0, 1].map((day) => (
        <section key={day} className="min-w-0 rounded-lg border border-line bg-surface">
          <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <SkeletonLine className="text-sm" width="w-32" />
            <SkeletonLine className="font-mono text-xs" width="w-4" />
          </header>
          <ul className="divide-y divide-line">
            {[0, 1].map((i) => (
              <PostCardSkeleton key={i} i={day * 2 + i} status={client} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** budget.tsx BudgetPanel: tiles, the cash-flow chart, then the tables. */
function BudgetBody() {
  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <FigureTile label="Spent this month" />
        <FigureTile label="Spent all time" />
        <FigureTile label="Planned budgets">
          <p className="mt-0.5 text-xs text-faint">Planned + running + done campaigns</p>
        </FigureTile>
      </div>
      <PanelSkeleton title="Marketing cash flow">
        <CashflowChartSkeleton />
      </PanelSkeleton>
      <NotedPanel title="Per campaign" note="Planned budget vs what the ledger says went out.">
        <ul className="divide-y divide-line">
          {[0, 1].map((i) => (
            <li key={i} className="space-y-2 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
                <SkeletonLine className="font-mono text-xs" width="w-24" />
              </div>
              <span className="block h-2 rounded-full bg-line/50" />
            </li>
          ))}
        </ul>
      </NotedPanel>
      <NotedPanel
        title="Marketing expenses"
        note="The same rows the Finance tab shows, filtered to marketing."
      >
        <ul className="divide-y divide-line">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <SkeletonLine className="text-sm" width={skeletonWidth(i + 1)} />
                <SkeletonLine className="mt-0.5 text-xs" width="w-28" />
              </span>
              <SkeletonLine className="shrink-0 font-mono text-sm" width="w-20" />
            </li>
          ))}
        </ul>
      </NotedPanel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The front door (app/(app)/marketing/page.tsx)
// ---------------------------------------------------------------------------

/** overview.tsx Overview: the General tab. */
function GeneralBody() {
  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <FigureTile label="Active clients" valueWidth="w-8" />
        <FigureTile label="Posted this month" valueWidth="w-8" />
        <FigureTile label="Publishing this week" valueWidth="w-8" />
        <FigureTile label="Spent this month" />
      </div>
      <NotedPanel title="Clients" note="Each one opens its workspace: posts, schedule, budget, links.">
        <ClientRows figures={["in flight", "posted this month", "spent this month"]} phoneLines={2} />
      </NotedPanel>
      <NotedPanel title="This week" note="Publishes in the next 7 days, across every client.">
        <ul className="divide-y divide-line">
          {[0, 1].map((i) => (
            <PostCardSkeleton key={i} i={i} />
          ))}
        </ul>
      </NotedPanel>
      <LinksSkeleton />
    </div>
  );
}

function MarketingSkeleton({ tab }: { tab: number }) {
  return (
    <ScreenSkeleton
      title="Marketing"
      phoneTitle="Marketing"
      description="The clients, what's going out for them, and what it costs."
    >
      <TabStripSkeleton tabs={["General", "Clients", "Schedule", "Budget"]} active={tab} />
      {tab === 1 ? (
        <section aria-hidden className="min-w-0 rounded-lg border border-line bg-surface">
          <ClientRows figures={["in flight", "posted"]} phoneLines={1} />
        </section>
      ) : tab === 2 ? (
        <ScheduleBody />
      ) : tab === 3 ? (
        <BudgetBody />
      ) : (
        <GeneralBody />
      )}
    </ScreenSkeleton>
  );
}

// ---------------------------------------------------------------------------
// A client's workspace (app/(app)/marketing/clients/[id]/page.tsx)
// ---------------------------------------------------------------------------

const LADDER = ["Idea", "Making", "Scheduled", "Posted"];

/**
 * post-board.tsx: four columns from xl (two from md); on a phone a status
 * control and one column. The board opens on the first rung with posts,
 * drawn as the first.
 */
function PostBoardSkeleton() {
  return (
    <div aria-hidden className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <span className="flex w-full shrink-0 overflow-hidden rounded-md border border-line md:hidden">
        {LADDER.map((label, i) => (
          <span
            key={label}
            className={cn(
              "chrome flex flex-1 items-center justify-center gap-1 px-3 py-1.5 touch:min-h-11",
              T13,
              i === 0 ? "bg-raised font-medium text-ink" : "text-faint"
            )}
          >
            {label}
            <SkeletonBlock className="inline-block h-[0.7em] w-2" />
          </span>
        ))}
      </span>
      {LADDER.map((label, column) => (
        <section
          key={label}
          className={cn("flex flex-col rounded-lg border border-line bg-surface", column > 0 && "max-md:hidden")}
        >
          <header className="border-b border-line px-3 py-2.5">
            <h3 className={cn("flex items-center justify-between gap-2 font-semibold text-ink", T13)}>
              {label}
              <SkeletonLine className="font-mono text-xs" width="w-3" />
            </h3>
          </header>
          <ul className="divide-y divide-line">
            {[0, 1].map((i) => (
              <PostCardSkeleton key={i} i={column + i} status={false} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const CLIENT_TABS = ["posts", "schedule", "campaigns", "budget", "links", "notes"];

function ClientWorkspaceSkeleton({ tab }: { tab: number }) {
  return (
    // The title is the client's name, the description its counts.
    <ScreenSkeleton text back="/marketing" description>
      <TabStripSkeleton tabs={["Posts", "Schedule", "Campaigns", "Budget", "Links", "Notes"]} active={tab} />
      {tab === 1 ? (
        <ScheduleBody client={false} />
      ) : tab === 2 ? (
        // campaigns.tsx: a panel per campaign.
        <div className="space-y-4">
          <PanelSkeleton title rows={2} />
          <PanelSkeleton title rows={2} />
        </div>
      ) : tab === 3 ? (
        <BudgetBody />
      ) : tab === 4 ? (
        <LinksSkeleton />
      ) : tab === 5 ? (
        <PanelSkeleton title="How this client works" rows={3} />
      ) : (
        <PostBoardSkeleton />
      )}
    </ScreenSkeleton>
  );
}

// ---------------------------------------------------------------------------
// A post (app/(app)/marketing/posts/[id]/page.tsx)
// ---------------------------------------------------------------------------

const POST_FIELDS: FieldRow[] = [
  {
    cols: 2,
    fields: [{ label: "Channel" }, { label: "Owner" }, { label: "Publish date" }, { label: "Campaign" }],
  },
  { label: "Live link" },
  {
    label: "Notes",
    kind: "textarea",
    rows: 6,
    hint: "The idea, the caption draft, whatever the person making it needs.",
  },
];

function PostSkeleton() {
  // The parent is the post's client, whose id isn't in the URL: the chevron
  // goes back, which is where the post was opened from.
  const back = useSkeletonBack();
  return (
    <div aria-busy="true">
      <span role="status" className="sr-only">
        Loading
      </span>
      <div>
        {/* Desktop's way back, named after the client. */}
        <span aria-hidden className={cn("inline-flex items-center gap-1.5 text-muted max-md:hidden", T13)}>
          <ArrowLeft className="size-3.5" aria-hidden />
          <SkeletonBlock className="inline-block h-[0.7em] w-24" />
        </span>
        <div className="md:mt-3">
          {/* Title: the post's; description: its status hint; the pill. */}
          <ScreenHeaderSkeleton text onBack={back} description action={<BadgeSkeleton width="w-14" />} />
        </div>
      </div>
      {/* The advance button and Delete are for writers only. */}
      <div className="mx-auto max-w-2xl lg:mx-0">
        <PanelSkeleton title="The post">
          <FieldRowsSkeleton rows={POST_FIELDS} className="space-y-4 px-4 py-4" />
        </PanelSkeleton>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Create forms (forms.tsx)
// ---------------------------------------------------------------------------

/** NewClientForm, on its default engagement (a retainer). */
const CLIENT_FIELDS: FieldRow[] = [
  { label: "Name" },
  { cols: 2, fields: [{ label: "Engagement" }, { label: "Posts a month" }] },
  { label: "Billing currency" },
  {
    label: "Ad account",
    hint: "Whose card gets charged for their ads. Their own, normally; we just manage it.",
  },
  {
    label: "Brand notes",
    kind: "textarea",
    rows: 5,
    hint: "Voice, what they'll never approve, best posting times, who signs off.",
  },
];

const NEW_POST_FIELDS: FieldRow[] = [
  { label: "Client" },
  { label: "Title" },
  {
    cols: 2,
    fields: [
      { label: "Channel" },
      { label: "Status" },
      { label: "Owner" },
      { label: "Publish date" },
      { label: "Campaign" },
    ],
  },
  {
    label: "Notes",
    kind: "textarea",
    rows: 5,
    hint: "The idea, the caption draft, whatever the person making it needs.",
  },
];

const CAMPAIGN_FIELDS: FieldRow[] = [
  { label: "Client" },
  { label: "Name" },
  {
    cols: 2,
    fields: [
      { label: "Channel", hint: "Where the content goes." },
      { label: "Ad platform", hint: "Where the money goes." },
      { label: "Status" },
      { label: "Budget" },
      { label: "Starts" },
      { label: "Ends" },
      { label: "Goal", hint: "What this campaign is for." },
      { label: "Target" },
    ],
  },
  { label: "Currency" },
  { label: "Link", hint: "Ad manager, brief, landing page." },
  { label: "Notes", kind: "textarea", rows: 4 },
];

const EXPENSE_FIELDS: FieldRow[] = [
  {
    cols: 2,
    fields: [
      { label: "Amount" },
      { label: "Currency" },
      { label: "Direction" },
      { label: "Date", hint: "Empty = today." },
      { label: "Client", hint: "Who the money was spent for." },
      { label: "Campaign", hint: "Ties the money to the plan it ran against." },
    ],
  },
  { label: "What it was", kind: "textarea", rows: 3 },
];

const under = (prefix: string) => (pathname: string) =>
  pathname === prefix || pathname.startsWith(prefix + "/");

export const marketingRoutes: RouteShape[] = [
  {
    match: (p) => p === "/marketing/new-post",
    render: () => (
      <CreateScreenSkeleton
        title="New post"
        hint="One row per thing that goes out: what it is, which client it's for, when it publishes. Nothing here is required, so fill in what you know."
        wide
        rows={NEW_POST_FIELDS}
      />
    ),
  },
  {
    match: (p) => p === "/marketing/new-campaign",
    render: () => (
      <CreateScreenSkeleton
        title="New campaign"
        hint="A campaign groups the videos that ran together and carries the budget and the goal they ran against."
        wide
        rows={CAMPAIGN_FIELDS}
      />
    ),
  },
  {
    match: (p) => p === "/marketing/new-expense",
    render: () => (
      <CreateScreenSkeleton
        title="Log a marketing expense"
        hint="Money spent from pocket: gear, boosts, freelancers. It lands in the company ledger with a marketing tag, so Finance and Budget always agree."
        rows={EXPENSE_FIELDS}
      />
    ),
  },
  {
    match: (p) => p === "/marketing/clients/new",
    render: () => (
      <CreateScreenSkeleton
        title="New client"
        hint="Everything in this section hangs off a client: their posts, their campaigns, their budget."
        rows={CLIENT_FIELDS}
      />
    ),
  },
  {
    match: under("/marketing/clients"),
    render: () => byQueryTab(CLIENT_TABS, (tab) => <ClientWorkspaceSkeleton tab={tab} />),
  },
  { match: under("/marketing/posts"), render: () => <PostSkeleton /> },
  {
    match: under("/marketing"),
    render: () =>
      byQueryTab(["general", "clients", "schedule", "budget"], (tab) => <MarketingSkeleton tab={tab} />),
  },
];
