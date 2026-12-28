import { type Currency } from "@/lib/types/management";

/**
 * The input pack's header — one row per project, holding the "sent" state.
 *
 * The row is created lazily, on the first answer or the first Send, so a
 * project nobody has been asked about yet has no row rather than an empty one.
 * `submitted_at` is a milestone, not a lock: the client can reopen the pack and
 * keep editing (see the note in 0072 §3a).
 */
export type ProjectIntake = {
  project_id: string;
  submitted_at: string | null;
  submitted_by: string | null;
  created_at: string;
  updated_at: string;
};

/** One scalar answer, keyed `"<card>.<field>"` against the catalogue in lib/intake.ts. */
export type ProjectIntakeAnswer = {
  project_id: string;
  key: string;
  value: string;
  updated_by: string | null;
  updated_at: string;
};

/**
 * One line of a repeating table in the pack — a product, a staff member, a
 * line of opening hours. `data` is column key → cell text; the COLUMNS are the
 * catalogue's business, which is why this is jsonb and not thirty tables.
 */
export type ProjectIntakeRow = {
  id: string;
  project_id: string;
  table_key: string;
  data: Record<string, string>;
  sort: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/* ── The client portal's two published surfaces (0074) ─────────────────────
 *
 * Both are things Kagu SAYS to a client, which is why they are their own rows
 * rather than a lens over `debug_tasks` and `transactions`. See the header of
 * 0074_client_portal.sql for why that distinction is load-bearing.
 */

export type MilestoneStatus = "planned" | "in_progress" | "done" | "blocked";

export const MILESTONE_STATUSES: MilestoneStatus[] = [
  "planned",
  "in_progress",
  "done",
  "blocked",
];

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  done: "Done",
  blocked: "Blocked",
};

/**
 * One phase of the build, written for the client rather than for the board.
 *
 * `weight` and `completion` (0075 §1) are what make it a PHASE rather than a
 * checkbox: a phase worth 20% of the project, sitting at 80% of itself, moves
 * the headline by 16 points. The arithmetic is in `milestoneProgress`.
 */
export type ProjectMilestone = {
  id: string;
  project_id: string;
  title: string;
  detail: string | null;
  status: MilestoneStatus;
  target_on: string | null;
  done_on: string | null;
  sort: number;
  /** The phase this one sits inside; null for a top-level phase. 0078 §1. */
  parent_id: string | null;
  /** 0 top-level, 1 sub-phase. Generated from `parent_id` — never written. */
  depth: number;
  /**
   * Top-level: share of the whole build, 0–100. 0 means "not weighted" (0075
   * §1c). Sub-phase: share of ITS PARENT. Two denominators, one column — the
   * level is what tells them apart.
   */
  weight: number;
  /** How far through this phase alone, 0–100. Forced to 100 when done. */
  completion: number;
  /** False keeps a half-planned step on the member side — see 0074 §1. */
  visible_to_client: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * A plan grouped for display: each top-level phase with its sub-phases under
 * it, both already in `sort` order from the query.
 *
 * Children are looked up by parent id rather than by position, so a plan that
 * mixes nested and flat phases renders correctly — which every project on the
 * system does today, since nothing had children before 0078.
 */
export function milestoneTree(
  milestones: ProjectMilestone[]
): { phase: ProjectMilestone; steps: ProjectMilestone[] }[] {
  const byParent = new Map<string, ProjectMilestone[]>();
  for (const m of milestones) {
    if (!m.parent_id) continue;
    const bucket = byParent.get(m.parent_id);
    if (bucket) bucket.push(m);
    else byParent.set(m.parent_id, [m]);
  }
  return milestones
    .filter((m) => !m.parent_id)
    .map((phase) => ({ phase, steps: byParent.get(phase.id) ?? [] }));
}

/**
 * Invoice currencies. A superset of `Currency` by ONE, and deliberately its own
 * type: `transactions` converts to TRY through `fx_rates`, and a dinar row over
 * there would drop silently out of every total (0074 §2).
 */
export type InvoiceCurrency = Currency | "IQD";

export const INVOICE_CURRENCIES: InvoiceCurrency[] = ["TRY", "USD", "EUR", "IQD"];

/** 'draft' is the one status a client never sees — the RLS policy hides it. */
export type InvoiceStatus = "draft" | "sent" | "paid" | "void";

export const INVOICE_STATUSES: InvoiceStatus[] = ["draft", "sent", "paid", "void"];

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  void: "Void",
};

export type ProjectInvoice = {
  id: string;
  project_id: string;
  number: string;
  title: string | null;
  amount: number;
  currency: InvoiceCurrency;
  issued_on: string;
  due_on: string | null;
  status: InvoiceStatus;
  paid_on: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/* ── What the client can go and look at (0082) ─────────────────────────────
 *
 * The plan says how far along a build is. This is the build itself: the
 * staging site on its .vercel.app address, the TestFlight invite that puts the
 * half-finished app on the client's own phone, the Figma board the screens
 * live on. Published the same way a milestone is, and hidden the same way
 * until somebody decides it is worth opening.
 */

/**
 * What the reader is being asked to DO with a link.
 *
 * Not a taxonomy of the web — five buckets, each of which changes the verb and
 * the icon on the client's page. "Open" next to a TestFlight invite is the
 * version of this feature that generates support messages.
 */
export type ProjectLinkKind =
  | "preview"
  | "install"
  | "design"
  | "document"
  | "other";

export const PROJECT_LINK_KINDS: ProjectLinkKind[] = [
  "preview",
  "install",
  "design",
  "document",
  "other",
];

/** The team's English. The portal maps the same five onto its own dictionary. */
export const PROJECT_LINK_KIND_LABELS: Record<ProjectLinkKind, string> = {
  preview: "Live preview",
  install: "App to install",
  design: "Design",
  document: "Document",
  other: "Link",
};

/**
 * What the team writes under each kind in the create form — the difference
 * between a producer picking the right one and picking the first one.
 */
export const PROJECT_LINK_KIND_HINTS: Record<ProjectLinkKind, string> = {
  preview: "A running site the client can open — staging, a .vercel.app build.",
  install: "Something they put on a device — TestFlight, Play Console, an APK.",
  design: "Screens to look at rather than use — Figma, a prototype.",
  document: "Something to read — a spec, a handover doc, a sheet.",
  other: "Anything else worth keeping in one place.",
};

export type ProjectLink = {
  id: string;
  project_id: string;
  /** The phase this belongs to, or null for "the project as a whole". */
  milestone_id: string | null;
  kind: ProjectLinkKind;
  label: string;
  url: string;
  detail: string | null;
  sort: number;
  /** False keeps a URL on the member side until it is worth opening — 0082 §1. */
  visible_to_client: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
