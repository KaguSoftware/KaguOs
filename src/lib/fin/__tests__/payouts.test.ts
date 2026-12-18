import { describe, expect, it } from "vitest";
import { earnedOn, paidOut, payoutsByPerson, projectBasis, projectPayouts } from "../payouts";
import { CATS, project, tx } from "./readfixtures";
import type { FinPartnerLedgerEntry, FinProjectShare } from "../types";

const share = (fin_project_id: string, partner_id: string, share_bp: number, active = true) =>
  ({ id: `${fin_project_id}-${partner_id}`, fin_project_id, partner_id, share_bp, active, notes: null }) as FinProjectShare;
const payout = (partner_id: string, fin_project_id: string, amount_minor: number, o: Partial<FinPartnerLedgerEntry> = {}) =>
  ({
    id: `${partner_id}-${amount_minor}`,
    partner_id,
    fin_project_id,
    kind: "project_payout",
    amount_minor,
    status: "posted",
    entry_date: "2026-12-01",
    ...o,
  }) as FinPartnerLedgerEntry;

const TXS = [
  // 1,200 TRY in (1,000 net + KDV), 300 TRY cost, on p1
  tx("i1", "2026-12-01", "in", "A1", 120000, { category_id: "inc", net_minor: 100000, kdv_minor: 20000, kdv_bp: 2000, fin_project_id: "p1" }),
  tx("c1", "2026-12-02", "out", "A1", 30000, { category_id: "exp", fin_project_id: "p1" }),
  // reversed income on p1 nets out
  tx("i2", "2026-12-03", "in", "A1", 50000, { category_id: "inc", fin_project_id: "p1" }),
  tx("i2r", "2026-12-04", "out", "A1", 50000, { category_id: "inc", fin_project_id: "p1", reverses_id: "i2" }),
  // other project and a void row are ignored
  tx("i3", "2026-12-05", "in", "A1", 999900, { category_id: "inc", fin_project_id: "p2" }),
  tx("i4", "2026-12-06", "in", "A1", 777700, { category_id: "inc", fin_project_id: "p1", status: "void" }),
];

describe("projectBasis", () => {
  it("revenue basis: net income of the project only", () => {
    expect(projectBasis(project("p1"), TXS, CATS)).toEqual({ incomeMinor: 100000, costMinor: 30000, basisMinor: 100000, basis: "revenue" });
  });
  it("profit basis: income less direct costs", () => {
    expect(projectBasis(project("p1", { payout_basis: "profit" }), TXS, CATS).basisMinor).toBe(70000);
  });
});

describe("earnedOn", () => {
  it("is the share of the basis, rounded half away from zero", () => {
    expect(earnedOn(100000, 1000)).toBe(10000);
    expect(earnedOn(15, 5000)).toBe(8);
  });
  it("nothing on a loss, on zero, or with no share", () => {
    expect(earnedOn(-5000, 2000)).toBe(0);
    expect(earnedOn(0, 2000)).toBe(0);
    expect(earnedOn(5000, 0)).toBe(0);
  });
});

describe("paidOut", () => {
  it("counts posted payouts for that person and project; reversals net out", () => {
    const ledger = [
      payout("a", "p1", -3000),
      payout("a", "p1", -2000, { id: "x" }),
      payout("a", "p1", 2000, { id: "xr", reverses_id: "x" }),
      payout("a", "p1", -9999, { id: "v", status: "void" }),
      payout("a", "p2", -500, { id: "other" }),
      payout("b", "p1", -700, { id: "b1" }),
      { ...payout("a", "p1", -100000, { id: "draw" }), kind: "draw", fin_project_id: null } as FinPartnerLedgerEntry,
    ];
    expect(paidOut(ledger, "a", "p1")).toBe(3000);
  });
});

describe("projectPayouts", () => {
  const partners = [{ id: "a", name: "Saeed" }, { id: "b", name: "Kemal" }, { id: "c", name: "Ali" }];
  it("earned, paid and owed per person, by share", () => {
    const rows = projectPayouts({
      projectId: "p1",
      basisMinor: 100000,
      shares: [share("p1", "a", 1000), share("p1", "b", 2000), share("p2", "c", 5000)],
      partners,
      ledger: [payout("a", "p1", -4000)],
    });
    expect(rows).toEqual([
      { partnerId: "b", name: "Kemal", shareBp: 2000, active: true, earnedMinor: 20000, paidMinor: 0, owedMinor: 20000 },
      { partnerId: "a", name: "Saeed", shareBp: 1000, active: true, earnedMinor: 10000, paidMinor: 4000, owedMinor: 6000 },
    ]);
  });
  it("a share turned off still shows what was paid, and earns nothing", () => {
    const rows = projectPayouts({
      projectId: "p1",
      basisMinor: 100000,
      shares: [share("p1", "a", 1000, false)],
      partners,
      ledger: [payout("a", "p1", -4000)],
    });
    expect(rows).toEqual([{ partnerId: "a", name: "Saeed", shareBp: 1000, active: false, earnedMinor: 0, paidMinor: 4000, owedMinor: -4000 }]);
  });
});

describe("payoutsByPerson", () => {
  it("rolls every project up per person, most owed first", () => {
    const r = payoutsByPerson({
      projects: [project("p1", { name: "Touch Padel" }), project("p2", { name: "Other" })],
      transactions: TXS,
      categories: CATS,
      shares: [share("p1", "a", 1000), share("p2", "a", 2000), share("p1", "b", 500)],
      partners: [{ id: "a", name: "Saeed" }, { id: "b", name: "Kemal" }],
      ledger: [payout("a", "p2", -100000)],
    });
    expect(r.map((p) => [p.name, p.earnedMinor, p.paidMinor, p.owedMinor])).toEqual([
      ["Saeed", 10000 + 199980, 100000, 109980],
      ["Kemal", 5000, 0, 5000],
    ]);
    expect(r[0].projects.map((x) => x.projectName)).toEqual(["Touch Padel", "Other"]);
  });
});
