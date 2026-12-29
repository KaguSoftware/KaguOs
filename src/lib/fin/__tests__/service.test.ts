import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addRecurringRule,
  confirmRecurringItem,
  createDeal,
  getOrFetchRate,
  materializeRecurring,
  reactivationPatch,
  recordInvoice,
  recordInvoicePayment,
  recordTransaction,
  reverseTransaction,
  updateDealStage,
  updateRecurringRule,
  voidTransaction,
  type Actor,
} from "../service";
import type { AddRecurringRuleInput, RecordTransactionInput } from "../schemas";
import { FakeDb } from "./fake-db";
import { rule as ruleRow } from "./readfixtures";

const U = "11111111-1111-4111-8111-111111111111";
const ui: Actor = { userId: U, source: "ui" };
const mcp: Actor = { userId: U, source: "mcp" };

function seeded() {
  const db = new FakeDb();
  db.seed("fin_fx_rates", [
    { rate_date: "2026-12-01", currency: "USD", forex_buying: "30.000000", forex_selling: "30.1" },
    { rate_date: "2026-12-10", currency: "USD", forex_buying: "33.000000", forex_selling: "33.1" },
  ]);
  db.seed("fin_settings", [{ default_kdv_bp: 2000 }]);
  return db;
}
const tx = (over: Record<string, unknown> = {}) =>
  ({ occurred_on: "2026-12-01", direction: "out", amount_minor: 10000, currency: "TRY", ...over }) as RecordTransactionInput;

beforeEach(() => {
  // No test may reach the network by accident.
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
});
afterEach(() => vi.unstubAllGlobals());

describe("recordTransaction", () => {
  it("preview returns the exact row and writes nothing", async () => {
    const db = seeded();
    const before = db.writes.length;
    const r = await recordTransaction(db.asClient(), mcp, tx({ currency: "USD", amount_minor: 12000, kdv_bp: 2000 }), { confirm: false });
    expect(r.ok && r.preview).toBe(true);
    if (!r.ok || !r.preview) throw new Error("x");
    expect(r.plan).toMatchObject({ amount_minor: 12000, net_minor: 10000, kdv_minor: 2000, kdv_bp: 2000, fx_rate: "30.000000", fx_source: "tcmb", amount_try_minor: 360000, source: "mcp", updated_by: U });
    expect(db.writes.length).toBe(before);
    expect(db.rows("fin_transactions")).toHaveLength(0);
  });

  it("confirm inserts exactly the previewed row, stamped with actor and source", async () => {
    const db = seeded();
    const input = tx({ currency: "USD", amount_minor: 5000, occurred_on: "2026-12-12" }); // Saturday -> Dec 10 bulletin
    const p = await recordTransaction(db.asClient(), mcp, input, { confirm: false });
    const c = await recordTransaction(db.asClient(), mcp, input, { confirm: true });
    if (!p.ok || !p.preview || !c.ok || c.preview) throw new Error("x");
    expect(c.record).toMatchObject({ ...p.plan, id: c.ids[0] });
    expect(c.record).toMatchObject({ fx_rate_date: "2026-12-10", amount_try_minor: 165000, created_by: U, updated_by: U, source: "mcp", status: "posted" });
  });

  it("TRY is identity; amount_includes_kdv=false treats the amount as net", async () => {
    const db = seeded();
    const r = await recordTransaction(db.asClient(), ui, tx({ kdv_bp: 2000, amount_includes_kdv: false }), { confirm: true });
    if (!r.ok || r.preview) throw new Error("x");
    expect(r.record).toMatchObject({ fx_source: "identity", fx_rate: "1", amount_minor: 12000, net_minor: 10000, kdv_minor: 2000, amount_try_minor: 12000, source: "ui" });
  });

  it("manual FX needs a reason and is flagged manual", async () => {
    const db = seeded();
    const bad = await recordTransaction(db.asClient(), ui, tx({ currency: "USD", fx_rate_override: "35" }), { confirm: true });
    expect(bad.ok).toBe(false);
    const good = await recordTransaction(db.asClient(), ui, tx({ currency: "USD", fx_rate_override: "35", fx_override_reason: "contract rate" }), { confirm: true });
    if (!good.ok || good.preview) throw new Error("x");
    expect(good.record).toMatchObject({ fx_source: "manual", amount_try_minor: 350000, fx_override_reason: "contract rate" });
  });

  it("validates transfers and duplicate import hashes", async () => {
    const db = seeded();
    expect((await recordTransaction(db.asClient(), ui, tx({ direction: "transfer" }), { confirm: true })).ok).toBe(false);
    const a = "22222222-2222-4222-8222-222222222222";
    expect((await recordTransaction(db.asClient(), ui, tx({ direction: "transfer", account_id: a, counter_account_id: a }), { confirm: true })).ok).toBe(false);
    const first = await recordTransaction(db.asClient(), ui, tx({ import_hash: "abc" }), { confirm: true });
    expect(first.ok).toBe(true);
    expect((await recordTransaction(db.asClient(), ui, tx({ import_hash: "abc" }), { confirm: true })).ok).toBe(false);
  });

  it("returns a readable error for invalid input", async () => {
    const r = await recordTransaction(seeded().asClient(), ui, tx({ amount_minor: 1.5 }), { confirm: true });
    expect(r).toMatchObject({ ok: false });
  });
});

describe("FX resolution", () => {
  it("weekend walks back past an unpublished Friday (404 = holiday, not stale) to the cached bulletin", async () => {
    const r = await getOrFetchRate(seeded().asClient(), "2026-12-13", "USD");
    expect(r).toEqual({ rate: "33.000000", rateDate: "2026-12-10", source: "tcmb" });
    expect(fetch).toHaveBeenCalledTimes(1); // only Friday the 11th is a business day without a cached bulletin
    const cachedHit = await getOrFetchRate(seeded().asClient(), "2026-12-10", "USD");
    expect(cachedHit?.rateDate).toBe("2026-12-10");
    expect(fetch).toHaveBeenCalledTimes(1); // cache hit: no network
  });

  it("fetches the TCMB archive for an uncached date and stores it idempotently", async () => {
    const xml = `<Tarih_Date Tarih="11.12.2026" Date="12/11/2026"><Currency Kod="USD" CurrencyCode="USD"><Unit>1</Unit><ForexBuying>33.5000</ForexBuying><ForexSelling>33.6000</ForexSelling></Currency></Tarih_Date>`;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("11122026") ? new Response(xml) : new Response("", { status: 404 }))));
    const db = seeded();
    const r = await getOrFetchRate(db.asClient(), "2026-12-11", "USD", { today: "2026-12-16" });
    expect(r).toMatchObject({ rate: "33.500000", rateDate: "2026-12-11", source: "tcmb" });
    await getOrFetchRate(db.asClient(), "2026-12-11", "USD", { today: "2026-12-16" });
    expect(db.rows("fin_fx_rates").filter((x) => x.rate_date === "2026-12-11")).toHaveLength(1);
  });

  it("persist:false (preview) never writes the cache", async () => {
    const xml = `<Tarih_Date Tarih="11.12.2026" Date="12/11/2026"><Currency Kod="USD" CurrencyCode="USD"><Unit>1</Unit><ForexBuying>33.5000</ForexBuying><ForexSelling>33.6000</ForexSelling></Currency></Tarih_Date>`;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(xml)));
    const db = seeded();
    const n = db.writes.length;
    const r = await getOrFetchRate(db.asClient(), "2026-12-11", "USD", { persist: false, today: "2026-12-16" });
    expect(r?.rate).toBe("33.500000");
    expect(db.writes.length).toBe(n);
  });

  it("TCMB down -> latest cached rate flagged tcmb_stale; nothing cached -> missing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    const db = seeded();
    const stale = await getOrFetchRate(db.asClient(), "2026-12-15", "USD", { today: "2026-12-16" });
    expect(stale).toMatchObject({ rate: "33.000000", source: "tcmb_stale" });
    const none = await recordTransaction(new FakeDb().asClient(), ui, tx({ currency: "EUR" }), { confirm: true });
    if (!none.ok || none.preview) throw new Error("x");
    expect(none.record).toMatchObject({ fx_source: "missing", amount_try_minor: null });
    expect(none.warnings?.length).toBe(1);
  });

  it("stops asking TCMB after the first failed fetch", async () => {
    const down = vi.fn(async () => { throw new Error("down"); });
    vi.stubGlobal("fetch", down);
    expect(await getOrFetchRate(new FakeDb().asClient(), "2026-12-15", "USD", { today: "2026-12-16" })).toBeNull();
    expect(down).toHaveBeenCalledTimes(1);
  });
});

describe("reverse / void / confirm", () => {
  async function posted(db: FakeDb, over: Record<string, unknown> = {}) {
    const r = await recordTransaction(db.asClient(), ui, tx(over), { confirm: true });
    if (!r.ok || r.preview) throw new Error("x");
    return r.ids[0];
  }

  it("reversal is a new opposite posted row linked by reverses_id; originals untouched", async () => {
    const db = seeded();
    const id = await posted(db, { direction: "in", category_id: "33333333-3333-4333-8333-333333333333" });
    const p = await reverseTransaction(db.asClient(), mcp, { transaction_id: id, reason: "wrong client" }, { confirm: false });
    expect(p.ok && p.preview).toBe(true);
    expect(db.rows("fin_transactions")).toHaveLength(1);
    const c = await reverseTransaction(db.asClient(), mcp, { transaction_id: id, reason: "wrong client", occurred_on: "2026-12-05" }, { confirm: true });
    if (!c.ok || c.preview) throw new Error("x");
    expect(c.record).toMatchObject({ direction: "out", amount_minor: 10000, reverses_id: id, status: "posted", source: "mcp", occurred_on: "2026-12-05", category_id: "33333333-3333-4333-8333-333333333333" });
    expect(db.rows("fin_transactions").find((r) => r.id === id)).toMatchObject({ status: "posted", direction: "in" });
  });

  it("swaps accounts for a transfer", async () => {
    const db = seeded();
    const a = "22222222-2222-4222-8222-222222222222";
    const b = "44444444-4444-4444-8444-444444444444";
    const id = await posted(db, { direction: "transfer", account_id: a, counter_account_id: b });
    const c = await reverseTransaction(db.asClient(), ui, { transaction_id: id, reason: "undo" }, { confirm: true });
    if (!c.ok || c.preview) throw new Error("x");
    expect(c.record).toMatchObject({ direction: "transfer", account_id: b, counter_account_id: a });
  });

  it("refuses double reversal, reversal of a reversal, pending and unknown rows", async () => {
    const db = seeded();
    const id = await posted(db);
    const rev = await reverseTransaction(db.asClient(), ui, { transaction_id: id, reason: "r" }, { confirm: true });
    if (!rev.ok || rev.preview) throw new Error("x");
    expect(await reverseTransaction(db.asClient(), ui, { transaction_id: id, reason: "again" }, { confirm: true })).toMatchObject({ ok: false, error: expect.stringContaining("already been reversed") });
    expect(await reverseTransaction(db.asClient(), ui, { transaction_id: rev.ids[0], reason: "r" }, { confirm: true })).toMatchObject({ ok: false, error: expect.stringContaining("itself a reversal") });
    const pend = await posted(db, { status: "pending" });
    expect((await reverseTransaction(db.asClient(), ui, { transaction_id: pend, reason: "r" }, { confirm: true })).ok).toBe(false);
    expect((await reverseTransaction(db.asClient(), ui, { transaction_id: "55555555-5555-4555-8555-555555555555", reason: "r" }, { confirm: true })).ok).toBe(false);
  });

  it("void works on pending only", async () => {
    const db = seeded();
    const pend = await posted(db, { status: "pending" });
    const ok = await voidTransaction(db.asClient(), mcp, { transaction_id: pend }, { confirm: true });
    expect(ok.ok).toBe(true);
    expect(db.rows("fin_transactions")[0]).toMatchObject({ status: "void", source: "mcp", updated_by: U });
    const id = await posted(db);
    expect((await voidTransaction(db.asClient(), ui, { transaction_id: id }, { confirm: true })).ok).toBe(false);
  });

  it("confirmRecurringItem posts, recomputing FX/KDV for a changed amount and date", async () => {
    const db = seeded();
    const id = await posted(db, { status: "pending", currency: "USD", amount_minor: 2000, kdv_bp: 2000 });
    const p = await confirmRecurringItem(db.asClient(), mcp, { transaction_id: id, amount_minor: 2400, occurred_on: "2026-12-10" }, { confirm: false });
    expect(p.ok && p.preview).toBe(true);
    expect(db.rows("fin_transactions")[0].status).toBe("pending");
    const c = await confirmRecurringItem(db.asClient(), mcp, { transaction_id: id, amount_minor: 2400, occurred_on: "2026-12-10" }, { confirm: true });
    if (!c.ok || c.preview) throw new Error("x");
    expect(c.record).toMatchObject({ status: "posted", amount_minor: 2400, net_minor: 2000, kdv_minor: 400, fx_rate: "33.000000", amount_try_minor: 79200, source: "mcp" });
    expect((await confirmRecurringItem(db.asClient(), ui, { transaction_id: id }, { confirm: true })).ok).toBe(false);
  });
});

describe("invoices and payments", () => {
  async function invoice(db: FakeDb, over: Record<string, unknown> = {}) {
    const r = await recordInvoice(db.asClient(), ui, { issue_date: "2026-12-01", currency: "USD", net_minor: 100000, status: "sent", ...over }, { confirm: true });
    if (!r.ok || r.preview) throw new Error(r.ok ? "x" : r.error);
    return r;
  }

  it("auto-numbers KG-YYYY-NNNN, computes KDV/gross/TRY, previews the number", async () => {
    const db = seeded();
    const p = await recordInvoice(db.asClient(), mcp, { issue_date: "2026-12-01", currency: "USD", net_minor: 100000 }, { confirm: false });
    if (!p.ok || !p.preview) throw new Error("x");
    expect((p.plan as { invoice: Record<string, unknown> }).invoice).toMatchObject({ internal_number: "KG-2026-0001", kdv_bp: 2000, kdv_minor: 20000, gross_minor: 120000, fx_rate: "30.000000", gross_try_minor: 3600000 });
    expect(db.rows("fin_invoices")).toHaveLength(0);
    const a = await invoice(db);
    const b = await invoice(db);
    expect(a.record).toMatchObject({ internal_number: "KG-2026-0001", source: "ui" });
    expect(b.record).toMatchObject({ internal_number: "KG-2026-0002" });
    expect((await recordInvoice(db.asClient(), ui, { issue_date: "2026-12-01", currency: "TRY", net_minor: 1, internal_number: "KG-2026-0001" }, { confirm: true })).ok).toBe(false);
  });

  it("links planned milestones as invoiced", async () => {
    const db = seeded();
    db.seed("fin_milestones", [{ name: "M1", status: "planned", fin_project_id: "p" }]);
    const mid = db.rows("fin_milestones")[0].id as string;
    const inv = await invoice(db, { milestone_ids: [mid] });
    expect(db.rows("fin_milestones")[0]).toMatchObject({ status: "invoiced", invoice_id: inv.ids[0] });
  });

  it("allocates payments: kur farkı, partial then paid, milestones paid, over-allocation refused", async () => {
    const db = seeded();
    db.seed("fin_milestones", [{ name: "M1", status: "planned", fin_project_id: "p" }]);
    const inv = await invoice(db, { milestone_ids: [db.rows("fin_milestones")[0].id as string] });
    const invoiceId = inv.ids[0];

    const over = await recordInvoicePayment(db.asClient(), mcp, { new_transaction: tx({ direction: "in", currency: "USD", amount_minor: 130000, occurred_on: "2026-12-10" }), allocations: [{ invoice_id: invoiceId, amount_minor: 130000 }] }, { confirm: true });
    expect(over.ok).toBe(false);
    expect(db.rows("fin_transactions")).toHaveLength(0);

    const input = { new_transaction: tx({ direction: "in", currency: "USD", amount_minor: 60000, occurred_on: "2026-12-10" }), allocations: [{ invoice_id: invoiceId, amount_minor: 60000 }] };
    const prev = await recordInvoicePayment(db.asClient(), mcp, input, { confirm: false });
    if (!prev.ok || !prev.preview) throw new Error("x");
    expect(prev.plan).toMatchObject({ kur_farki_total_try_minor: 180000 });
    expect(db.rows("fin_transactions")).toHaveLength(0);
    expect(db.rows("fin_invoice_payments")).toHaveLength(0);

    const first = await recordInvoicePayment(db.asClient(), mcp, input, { confirm: true });
    if (!first.ok || first.preview) throw new Error(first.ok ? "x" : first.error);
    expect(db.rows("fin_invoice_payments")[0]).toMatchObject({ amount_minor: 60000, invoice_fx_rate: "30.000000", payment_fx_rate: "33.000000", kur_farki_try_minor: 180000, source: "mcp", updated_by: U, status: "active" });
    expect(db.rows("fin_transactions")[0]).toMatchObject({ direction: "in", status: "posted", source: "mcp" });
    expect(db.rows("fin_invoices").find((i) => i.id === invoiceId)?.status).toBe("partially_paid");
    expect(db.rows("fin_milestones")[0].status).toBe("invoiced");

    // Pay the rest with an existing transaction; can't allocate more than the payment holds.
    const t2 = await recordTransaction(db.asClient(), ui, tx({ direction: "in", currency: "USD", amount_minor: 60000, occurred_on: "2026-12-10" }), { confirm: true });
    if (!t2.ok || t2.preview) throw new Error("x");
    const tooMuch = await recordInvoicePayment(db.asClient(), mcp, { transaction_id: t2.ids[0], allocations: [{ invoice_id: invoiceId, amount_minor: 60001 }] }, { confirm: true });
    expect(tooMuch.ok).toBe(false);
    const rest = await recordInvoicePayment(db.asClient(), mcp, { transaction_id: t2.ids[0], allocations: [{ invoice_id: invoiceId, amount_minor: 60000 }] }, { confirm: true });
    expect(rest.ok).toBe(true);
    expect(db.rows("fin_invoices").find((i) => i.id === invoiceId)?.status).toBe("paid");
    expect(db.rows("fin_milestones")[0].status).toBe("paid");
    // Fully paid: nothing more to allocate.
    expect((await recordInvoicePayment(db.asClient(), mcp, { transaction_id: t2.ids[0], allocations: [{ invoice_id: invoiceId, amount_minor: 1 }] }, { confirm: true })).ok).toBe(false);
  });

  it("a payment takes its invoice's project and KDV rate when they are left out", async () => {
    const db = seeded();
    const project = "66666666-6666-4666-8666-666666666666";
    const inv = await invoice(db, { currency: "TRY", fin_project_id: project });
    const allocations = [{ invoice_id: inv.ids[0], amount_minor: 60000 }];
    const made = await recordInvoicePayment(db.asClient(), mcp, { new_transaction: tx({ direction: "in", amount_minor: 60000 }), allocations }, { confirm: true });
    expect(made.ok).toBe(true);
    expect(db.rows("fin_transactions")[0]).toMatchObject({ fin_project_id: project, amount_minor: 60000, net_minor: 50000, kdv_minor: 10000 });

    // Money already in the books on no project gets the project, and nothing else changes.
    const t = await recordTransaction(db.asClient(), ui, tx({ direction: "in", amount_minor: 60000 }), { confirm: true });
    if (!t.ok || t.preview) throw new Error("x");
    expect((await recordInvoicePayment(db.asClient(), mcp, { transaction_id: t.ids[0], allocations }, { confirm: true })).ok).toBe(true);
    expect(db.rows("fin_transactions")[1]).toMatchObject({ fin_project_id: project, amount_minor: 60000, kdv_bp: null });
  });

  it("reversing a payment reopens its invoice and milestone, and unties the client schedule", async () => {
    const db = seeded();
    db.seed("fin_milestones", [{ name: "M1", status: "planned", fin_project_id: "p" }]);
    const inv = await invoice(db, { currency: "TRY", milestone_ids: [db.rows("fin_milestones")[0].id as string] });
    const pay = async (amount: number) => {
      const r = await recordInvoicePayment(db.asClient(), ui, { new_transaction: tx({ direction: "in", amount_minor: amount }), allocations: [{ invoice_id: inv.ids[0], amount_minor: amount }] }, { confirm: true });
      if (!r.ok || r.preview) throw new Error(r.ok ? "x" : r.error);
      return r.ids[0];
    };
    const first = await pay(50000);
    const second = await pay(70000);
    db.seed("project_payment_installments", [{ status: "paid", fin_transaction_id: second }, { status: "paid", fin_transaction_id: first }]);
    expect(db.rows("fin_invoices")[0].status).toBe("paid");

    const writes = db.writes.length;
    const p = await reverseTransaction(db.asClient(), ui, { transaction_id: second, reason: "bounced" }, { confirm: false });
    expect(p.ok && p.warnings).toHaveLength(2);
    expect(db.writes).toHaveLength(writes);

    expect((await reverseTransaction(db.asClient(), ui, { transaction_id: second, reason: "bounced" }, { confirm: true })).ok).toBe(true);
    expect(db.rows("fin_invoices")[0].status).toBe("partially_paid");
    expect(db.rows("fin_milestones")[0].status).toBe("invoiced");
    expect(db.rows("fin_invoice_payments").map((r) => r.status)).toEqual(["active", "void"]);
    expect(db.rows("project_payment_installments")).toMatchObject([{ status: "paid", fin_transaction_id: null }, { status: "paid", fin_transaction_id: first }]);

    // The reversed payment can't be used again; the open part can be paid again.
    const again = await recordInvoicePayment(db.asClient(), ui, { transaction_id: second, allocations: [{ invoice_id: inv.ids[0], amount_minor: 70000 }] }, { confirm: true });
    expect(again).toMatchObject({ ok: false, error: expect.stringContaining("reversed") });
    expect((await reverseTransaction(db.asClient(), ui, { transaction_id: first, reason: "bounced" }, { confirm: true })).ok).toBe(true);
    expect(db.rows("fin_invoices")[0].status).toBe("sent");
  });

  it("refuses a payment in a different currency than the invoice", async () => {
    const db = seeded();
    const inv = await invoice(db);
    const r = await recordInvoicePayment(db.asClient(), mcp, { new_transaction: tx({ direction: "in", amount_minor: 1000 }), allocations: [{ invoice_id: inv.ids[0], amount_minor: 1000 }] }, { confirm: true });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("currency") });
  });
});

describe("deals", () => {
  it("creates the client by name when missing, reuses it when present", async () => {
    const db = seeded();
    const p = await createDeal(db.asClient(), mcp, { counterparty_name: "Acme", title: "Site", probability: 50, amount_minor: 100000, currency: "USD" }, { confirm: false });
    expect(p.ok && p.preview).toBe(true);
    expect(db.rows("fin_counterparties")).toHaveLength(0);
    const c = await createDeal(db.asClient(), mcp, { counterparty_name: "Acme", title: "Site", probability: 50, amount_minor: 100000, currency: "USD" }, { confirm: true });
    expect(c.ok).toBe(true);
    expect(db.rows("fin_counterparties")[0]).toMatchObject({ name: "Acme", type: "client", source: "mcp" });
    await createDeal(db.asClient(), mcp, { counterparty_name: "acme", title: "App", probability: 20 }, { confirm: true });
    expect(db.rows("fin_counterparties")).toHaveLength(1);
    expect(db.rows("fin_deals")).toHaveLength(2);
  });

  it("won deal becomes a project with milestones from the payment schedule", async () => {
    const db = seeded();
    const d = await createDeal(db.asClient(), ui, { counterparty_name: "Acme", title: "Site", probability: 90, amount_minor: 100000, currency: "USD", payment_schedule: [{ date: "2027-01-10", amount_minor: 40000 }, { date: "2027-02-10", amount_minor: 60000 }] }, { confirm: true });
    if (!d.ok || d.preview) throw new Error("x");
    const dealId = d.ids[0];
    const prev = await updateDealStage(db.asClient(), ui, { deal_id: dealId, stage: "won" }, { confirm: false });
    expect(prev.ok && prev.preview).toBe(true);
    expect(db.rows("fin_projects")).toHaveLength(0);
    const r = await updateDealStage(db.asClient(), ui, { deal_id: dealId, stage: "won" }, { confirm: true });
    expect(r.ok).toBe(true);
    expect(db.rows("fin_projects")[0]).toMatchObject({ name: "Site", billing_model: "milestone", contract_value_minor: 100000 });
    expect(db.rows("fin_milestones").map((m) => m.amount_minor)).toEqual([40000, 60000]);
    expect(db.rows("fin_deals")[0]).toMatchObject({ stage: "won", fin_project_id: db.rows("fin_projects")[0].id });
    expect((await updateDealStage(db.asClient(), ui, { deal_id: dealId, stage: "lost" }, { confirm: true })).ok).toBe(false);
  });
});

describe("recurring", () => {
  const rule = { description: "Claude", direction: "out", amount_minor: 12000, currency: "USD", interval: "monthly", next_date: "2026-10-15" } as AddRecurringRuleInput;

  it("addRecurringRule stores interval_months and previews without writing", async () => {
    const db = seeded();
    const p = await addRecurringRule(db.asClient(), mcp, rule, { confirm: false });
    expect(p.ok && p.preview).toBe(true);
    expect(db.rows("fin_recurring_rules")).toHaveLength(0);
    const c = await addRecurringRule(db.asClient(), mcp, { ...rule, interval: "yearly" }, { confirm: true });
    if (!c.ok || c.preview) throw new Error("x");
    expect(c.record).toMatchObject({ interval_months: 12, anchor_day: 15, auto_post: false, active: true, source: "mcp" });
  });

  it("materializes missed periods as PENDING rows, idempotently, then advances next_date", async () => {
    const db = seeded();
    db.seed("fin_fx_rates", [{ rate_date: "2026-10-15", currency: "USD", forex_buying: "31", forex_selling: "31" }, { rate_date: "2026-11-13", currency: "USD", forex_buying: "32", forex_selling: "32" }, { rate_date: "2026-12-15", currency: "USD", forex_buying: "34", forex_selling: "34" }]);
    await addRecurringRule(db.asClient(), ui, rule, { confirm: true });
    const system: Actor = { userId: null, source: "recurring" };
    const r1 = await materializeRecurring(db.asClient(), system, "2026-12-16");
    expect(r1.created).toHaveLength(3);
    expect(r1.errors).toEqual([]);
    const rows = db.rows("fin_transactions");
    expect(rows.map((r) => r.recurring_due_on).sort()).toEqual(["2026-10-15", "2026-11-15", "2026-12-15"]);
    expect(rows.every((r) => r.status === "pending" && r.source === "recurring" && r.updated_by === null)).toBe(true);
    expect(db.rows("fin_recurring_rules")[0].next_date).toBe("2027-01-15");

    const r2 = await materializeRecurring(db.asClient(), system, "2026-12-16");
    expect(r2.created).toHaveLength(0);

    // Crash-recovery: next_date rolled back -> still no duplicates (unique per rule+due).
    db.rows("fin_recurring_rules")[0].next_date = "2026-10-15";
    const r3 = await materializeRecurring(db.asClient(), system, "2026-12-16");
    expect(r3.created).toHaveLength(0);
    expect(r3.skippedExisting).toBe(3);
    expect(db.rows("fin_transactions")).toHaveLength(3);
  });

  it("retires a rule whose end_date has passed", async () => {
    const db = seeded();
    await addRecurringRule(db.asClient(), ui, { ...rule, currency: "TRY", end_date: "2026-11-30" }, { confirm: true });
    const r = await materializeRecurring(db.asClient(), { userId: null, source: "recurring" }, "2026-12-16");
    expect(r.created).toHaveLength(2);
    expect(db.rows("fin_recurring_rules")[0].active).toBe(false);
  });

  it("moving next_date moves the charge day with it, unless one is given", async () => {
    const db = seeded();
    const c = await addRecurringRule(db.asClient(), ui, { ...rule, next_date: "2027-01-05" }, { confirm: true });
    if (!c.ok || c.preview) throw new Error("x");
    const move = { rule_id: c.ids[0], reason: "New billing day" };
    const row = db.rows("fin_recurring_rules")[0];
    expect((await updateRecurringRule(db.asClient(), mcp, { ...move, next_date: "2027-01-20" }, { confirm: true }, "2026-12-16")).ok).toBe(true);
    expect(row).toMatchObject({ next_date: "2027-01-20", anchor_day: 20 });
    expect((await updateRecurringRule(db.asClient(), mcp, { ...move, next_date: "2027-01-25", anchor_day: 3 }, { confirm: true }, "2026-12-16")).ok).toBe(true);
    expect(row).toMatchObject({ next_date: "2027-01-25", anchor_day: 3 });
  });

  it("reactivation skips the months a rule was off", () => {
    expect(reactivationPatch(ruleRow({ next_date: "2026-01-31" }), "2026-06-10")).toEqual({ active: true, next_date: "2026-06-30", anchor_day: 31 });
    expect(reactivationPatch(ruleRow({ next_date: "2026-06-10" }), "2026-06-10")).toMatchObject({ next_date: "2026-06-10" });
    expect(reactivationPatch(ruleRow({ next_date: "2026-01-10", end_date: "2026-03-01" }), "2026-06-10")).toBeNull();
  });
});
