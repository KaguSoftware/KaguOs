/**
 * Per-project shares (0096). A person's share of a project is a cut of that
 * project's income (or of its income less direct costs, by payout_basis).
 *
 *   earned = basis x share_bp / 10000   (never below 0)
 *   paid   = what was paid out for that project (project_payout entries,
 *            stored negative: a payout lowers what the company owes)
 *   owed   = earned - paid
 *
 * All amounts are TRY minor units. Pure: no database, no clock.
 */
import { applyBp } from "./money";
import { classifyPosted, txTry } from "./readutil";
import type {
  FinCategory,
  FinPartner,
  FinPartnerLedgerEntry,
  FinProject,
  FinProjectShare,
  FinTransaction,
  PayoutBasis,
} from "./types";

export type ProjectBasis = { incomeMinor: number; costMinor: number; basisMinor: number; basis: PayoutBasis };

/** Posted income and direct costs tagged to one project, in TRY, KDV excluded (KDV is the state's, not the project's). */
export function projectBasis(
  project: Pick<FinProject, "id" | "payout_basis">,
  transactions: FinTransaction[],
  categories: FinCategory[]
): ProjectBasis {
  let incomeMinor = 0;
  let costMinor = 0;
  const mine = transactions.filter((t) => t.fin_project_id === project.id);
  // Reversals reference rows of the same project, so classifying the subset is enough.
  for (const c of classifyPosted(mine, categories)) {
    const v = c.sign * txTry(c.tx, c.tx.net_minor ?? c.tx.amount_minor);
    if (c.kind === "income") incomeMinor += v;
    else costMinor += v;
  }
  const basis: PayoutBasis = project.payout_basis === "profit" ? "profit" : "revenue";
  return { incomeMinor, costMinor, basisMinor: basis === "profit" ? incomeMinor - costMinor : incomeMinor, basis };
}

/** A share of a basis. Nothing is earned on a loss or on nothing. */
export function earnedOn(basisMinor: number, shareBp: number): number {
  return basisMinor > 0 && shareBp > 0 ? applyBp(basisMinor, shareBp) : 0;
}

/** Paid out to one person for one project: minus the sum of posted project_payout rows. */
export function paidOut(
  entries: Pick<FinPartnerLedgerEntry, "partner_id" | "kind" | "status" | "amount_minor" | "fin_project_id">[],
  partnerId: string,
  projectId: string
): number {
  let total = 0;
  for (const e of entries) {
    if (e.kind !== "project_payout" || e.status !== "posted") continue;
    if (e.partner_id !== partnerId || e.fin_project_id !== projectId) continue;
    total -= e.amount_minor;
  }
  return total;
}

export type PayoutRow = {
  partnerId: string;
  name: string;
  shareBp: number;
  active: boolean;
  earnedMinor: number;
  paidMinor: number;
  owedMinor: number;
};

/**
 * One row per person on the project: everyone with an active share, plus
 * anyone already paid for it (a share turned off later still shows what was
 * paid). Ordered by share, largest first, then name.
 */
export function projectPayouts(args: {
  projectId: string;
  basisMinor: number;
  shares: Pick<FinProjectShare, "fin_project_id" | "partner_id" | "share_bp" | "active">[];
  partners: Pick<FinPartner, "id" | "name">[];
  ledger: Pick<FinPartnerLedgerEntry, "partner_id" | "kind" | "status" | "amount_minor" | "fin_project_id">[];
}): PayoutRow[] {
  const names = new Map(args.partners.map((p) => [p.id, p.name]));
  const shareOf = new Map(
    args.shares.filter((s) => s.fin_project_id === args.projectId).map((s) => [s.partner_id, s])
  );
  const ids = new Set<string>();
  for (const s of shareOf.values()) if (s.active) ids.add(s.partner_id);
  for (const e of args.ledger) {
    if (e.kind === "project_payout" && e.fin_project_id === args.projectId && e.status === "posted") ids.add(e.partner_id);
  }
  const rows: PayoutRow[] = [];
  for (const partnerId of ids) {
    const share = shareOf.get(partnerId);
    const active = Boolean(share?.active);
    const shareBp = share?.share_bp ?? 0;
    const earnedMinor = active ? earnedOn(args.basisMinor, shareBp) : 0;
    const paidMinor = paidOut(args.ledger, partnerId, args.projectId);
    rows.push({
      partnerId,
      name: names.get(partnerId) ?? "Unknown person",
      shareBp,
      active,
      earnedMinor,
      paidMinor,
      owedMinor: earnedMinor - paidMinor,
    });
  }
  return rows.sort((a, b) => b.shareBp - a.shareBp || a.name.localeCompare(b.name));
}

export type PersonTotal = {
  partnerId: string;
  name: string;
  earnedMinor: number;
  paidMinor: number;
  owedMinor: number;
  projects: (PayoutRow & { projectId: string; projectName: string })[];
};

/** Every project's rows, rolled up per person. Ordered by what is owed, most first. */
export function payoutsByPerson(args: {
  projects: Pick<FinProject, "id" | "name" | "payout_basis">[];
  transactions: FinTransaction[];
  categories: FinCategory[];
  shares: FinProjectShare[];
  partners: Pick<FinPartner, "id" | "name">[];
  ledger: FinPartnerLedgerEntry[];
}): PersonTotal[] {
  const byPerson = new Map<string, PersonTotal>();
  for (const project of args.projects) {
    const { basisMinor } = projectBasis(project, args.transactions, args.categories);
    const rows = projectPayouts({
      projectId: project.id,
      basisMinor,
      shares: args.shares,
      partners: args.partners,
      ledger: args.ledger,
    });
    for (const r of rows) {
      const cur =
        byPerson.get(r.partnerId) ??
        { partnerId: r.partnerId, name: r.name, earnedMinor: 0, paidMinor: 0, owedMinor: 0, projects: [] };
      cur.earnedMinor += r.earnedMinor;
      cur.paidMinor += r.paidMinor;
      cur.owedMinor += r.owedMinor;
      cur.projects.push({ ...r, projectId: project.id, projectName: project.name });
      byPerson.set(r.partnerId, cur);
    }
  }
  return [...byPerson.values()].sort((a, b) => b.owedMinor - a.owedMinor || a.name.localeCompare(b.name));
}
