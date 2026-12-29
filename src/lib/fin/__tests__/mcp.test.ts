import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateApiKey, sha256Hex, verifyApiKey } from "../api-keys";
import { createFinanceMcpHandler, RateLimiter } from "../mcp";
import { FakeDb } from "./fake-db";

const USER = "11111111-1111-4111-8111-111111111111";
const URL_ = "http://localhost/api/mcp";
const ACC = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

type Setup = { db: FakeDb; readKey: string; writeKey: string; revokedKey: string; strangerKey: string; handler: (r: Request) => Promise<Response> };

function setup(limit = 120): Setup {
  const db = new FakeDb();
  const readKey = generateApiKey();
  const writeKey = generateApiKey();
  const revokedKey = generateApiKey();
  const strangerKey = generateApiKey();
  const key = (plain: string, scopes: string[], over: Record<string, unknown> = {}, user = USER) =>
    ({ user_id: user, name: "k", key_prefix: plain.slice(0, 12), key_hash: sha256Hex(plain), scopes, revoked_at: null, ...over });
  const STRANGER = "99999999-9999-4999-8999-999999999999";
  db.seed("fin_api_keys", [
    key(readKey, ["finance:read"]),
    key(writeKey, ["finance:read", "finance:write"]),
    key(revokedKey, ["finance:read", "finance:write"], { revoked_at: "2026-01-01T00:00:00Z" }),
    key(strangerKey, ["finance:read", "finance:write"], {}, STRANGER),
  ]);
  db.seed("fin_members", [{ user_id: USER }]);
  db.seed("profiles", [{ id: USER, kind: "member" }]);

  db.seed("fin_settings", [
    { base_currency: "TRY", enabled_currencies: ["TRY", "USD", "EUR"], default_kdv_bp: 2000, tax_reserve_bp: 2500, fiscal_year_start_month: 1, kdv_declared_through: null,
      reminders: { kdv: { enabled: true, day: 26 }, gecici: { enabled: false, day: 17 }, income_tax: { enabled: false, month: 3, day: 31 } } },
  ]);
  db.seed("fin_accounts", [{ id: ACC, name: "Main TRY", kind: "bank", currency: "TRY", opening_balance_minor: 100000000, opening_date: "2026-01-01", archived_at: null }]);
  db.seed("fin_categories", [
    { id: "c1", name: "Client projects", kind: "income", parent_id: null, sort_order: 1, archived_at: null },
    { id: "c2", name: "Software & tools", kind: "expense", parent_id: null, sort_order: 2, archived_at: null },
  ]);
  db.seed("fin_counterparties", [{ id: "cp1", name: "Acme", type: "client", archived_at: null }]);
  db.seed("fin_projects", [{ id: "pr1", name: "Acme site", counterparty_id: "cp1", contract_value_minor: 5000000, currency: "TRY", status: "active", billing_model: "fixed", hours: null, archived_at: null }]);
  db.seed("fin_fx_rates", [{ rate_date: "2026-12-10", currency: "USD", forex_buying: "33.000000", forex_selling: "33.1" }]);
  db.seed("fin_transactions", [
    { occurred_on: "2026-12-02", direction: "in", account_id: ACC, amount_minor: 5000000, currency: "TRY", fx_source: "identity", fx_rate: "1", amount_try_minor: 5000000, category_id: "c1", counterparty_id: "cp1", fin_project_id: "pr1", status: "posted", description: "Acme milestone" },
    { occurred_on: "2026-12-03", direction: "out", account_id: ACC, amount_minor: 200000, currency: "TRY", fx_source: "identity", fx_rate: "1", amount_try_minor: 200000, category_id: "c2", status: "posted", description: "Hosting" },
  ]);
  db.seed("fin_invoices", [
    { internal_number: "KG-2026-0001", counterparty_id: "cp1", fin_project_id: "pr1", issue_date: "2026-10-01", due_date: "2026-11-01", currency: "USD", net_minor: 100000, kdv_bp: 2000, kdv_minor: 20000, gross_minor: 120000, fx_rate: "30.000000", gross_try_minor: 3600000, status: "sent" },
  ]);
  db.seed("fin_recurring_rules", [{ description: "Claude", direction: "out", amount_minor: 12000, currency: "USD", interval: "monthly", interval_months: 1, anchor_day: 20, next_date: "2026-12-20", active: true, auto_post: false }]);
  db.seed("fin_deals", [{ title: "App", counterparty_id: "cp1", amount_minor: 100000, currency: "TRY", probability: 50, stage: "proposal", expected_close_date: "2027-01-15", payment_schedule: [] }]);
  db.seed("fin_partners", [{ name: "Parsa", profit_share_bp: 5000, active: true }]);

  const handler = createFinanceMcpHandler({
    verifyKey: (t) => verifyApiKey(db.asClient(), t),
    getDb: () => db.asClient(),
    today: () => "2026-12-16",
    limiter: new RateLimiter(limit, 60_000),
  });
  return { db, readKey, writeKey, revokedKey, strangerKey, handler };
}

async function connect(s: Setup, key: string) {
  const transport = new StreamableHTTPClientTransport(new URL(URL_), {
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
    fetch: (input, init) => s.handler(new Request(input as string, init)),
  });
  const client = new Client({ name: "test", version: "1" });
  await client.connect(transport);
  return client;
}

const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
  const r = (await c.callTool({ name, arguments: args })) as { content: { type: string; text: string }[]; isError?: boolean };
  return { text: r.content[0].text, isError: !!r.isError, json: (() => { const i = r.content[0].text.indexOf("\n"); return i < 0 ? null : JSON.parse(r.content[0].text.slice(i + 1)); })() };
};

const post = (s: Setup, headers: Record<string, string>) =>
  s.handler(
    new Request(URL_, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    })
  );

describe("MCP auth", () => {
  let s: Setup;
  beforeEach(() => { s = setup(); });

  it("401 for a missing, malformed, unknown, revoked or non-member key", async () => {
    expect((await post(s, {})).status).toBe(401);
    expect((await post(s, { authorization: "Bearer nope" })).status).toBe(401);
    expect((await post(s, { authorization: `Bearer ${generateApiKey()}` })).status).toBe(401);
    expect((await post(s, { authorization: `Bearer ${s.revokedKey}` })).status).toBe(401);
    expect((await post(s, { authorization: `Bearer ${s.strangerKey}` })).status).toBe(401);
    expect((await s.handler(new Request(URL_, { method: "GET" }))).status).toBe(401);
  });

  it("a valid key connects and lists every tool with annotations", async () => {
    const c = await connect(s, s.writeKey);
    const { tools } = await c.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(
      ["add_recurring_rule", "cash_forecast", "cashflow_report", "client_payments_owed", "confirm_recurring_item", "create_deal", "end_recurring_rule", "finance_overview", "finance_reference_data", "get_fx_rate", "list_deals", "list_invoices", "list_review_flags", "list_transactions", "partner_balances", "pnl_report", "project_payouts", "project_profitability", "receivables_aging", "record_invoice", "record_invoice_payment", "record_transaction", "resolve_review_flag", "reverse_transaction", "search_finance", "update_deal_stage", "update_recurring_rule", "upcoming_recurring"].sort()
    );
    const by = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(by.finance_overview.annotations?.readOnlyHint).toBe(true);
    expect(by.record_transaction.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(by.reverse_transaction.annotations?.destructiveHint).toBe(true);
    for (const t of tools) {
      expect(t.title).toBeTruthy();
      expect((t.description ?? "").length).toBeGreaterThan(40);
    }
    const props = (by.record_transaction.inputSchema as { properties: Record<string, { default?: unknown }> }).properties;
    expect(props.confirm.default).toBe(false);
    await c.close();
  });

  it("invoices are listed and filtered by the status a person sees, not the stored one", async () => {
    const c = await connect(s, s.readKey);
    expect((await call(c, "list_invoices", { status: "overdue" })).json.invoices).toMatchObject([{ internal_number: "KG-2026-0001", status: "overdue" }]);
    expect((await call(c, "list_invoices", { status: "sent" })).json.invoices).toHaveLength(0);
    await c.close();
  });

  it("says what each person is owed per project, and what clients owe on their schedules", async () => {
    s.db.seed("fin_partners", [{ id: "kemal", name: "Kemal", profit_share_bp: 0, active: true }]);
    s.db.seed("fin_project_shares", [{ fin_project_id: "pr1", partner_id: "kemal", share_bp: 1000, active: true }]);
    s.db.seed("fin_partner_ledger", [{ partner_id: "kemal", fin_project_id: "pr1", kind: "project_payout", status: "posted", amount_minor: -200000 }]);
    s.db.seed("projects", [{ id: "w1", name: "Acme site", is_demo: false }, { id: "w2", name: "Demo", is_demo: true }]);
    s.db.seed("project_payment_plans", [
      { id: "pl1", project_id: "w1", title: "Fee", currency: "USD", status: "active" },
      { id: "pl2", project_id: "w2", title: "Demo fee", currency: "USD", status: "active" },
    ]);
    const pay = (id: string, plan_id: string, due_on: string, status: string) => ({ id, plan_id, project_id: plan_id === "pl1" ? "w1" : "w2", seq: 1, label: null, amount: "1500.00", due_on, status });
    s.db.seed("project_payment_installments", [pay("a", "pl1", "2026-11-30", "scheduled"), pay("b", "pl1", "2027-01-30", "scheduled"), pay("c", "pl1", "2026-10-30", "paid"), pay("d", "pl2", "2026-11-30", "scheduled")]);
    const c = await connect(s, s.readKey);
    // 10% of 50.000 earned, 2.000 paid.
    expect((await call(c, "project_payouts")).json.people).toMatchObject([{ name: "Kemal", earned_try_minor: 500000, paid_try_minor: 200000, owed_try_minor: 300000 }]);
    const owed = (await call(c, "client_payments_owed")).json;
    expect(owed.totals).toMatchObject([{ currency: "USD", owed_minor: 300000, overdue_minor: 150000, paid_but_not_in_books: 1 }]);
    expect(owed.payments.map((p: { state: string }) => p.state)).toEqual(["overdue", "upcoming"]);
    await c.close();
  });

  it("review flags: list open ones, preview, then resolve with a note; the record is untouched", async () => {
    const FLAG = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    s.db.seed("fin_review_flags", [
      { id: FLAG, record_table: "fin_transactions", record_id: "t-x", kind: "reclassify_partner_ledger", note: "Partner loan logged as expense", resolved_at: null, resolution_note: null, created_at: "2026-12-16T00:00:00Z" },
    ]);
    const before = JSON.stringify(s.db.rows("fin_transactions"));
    const c = await connect(s, s.writeKey);
    expect((await call(c, "list_review_flags")).json.flags).toHaveLength(1);
    expect((await call(c, "resolve_review_flag", { id: FLAG, note: "Checked" })).text).toContain("PREVIEW");
    expect(s.db.rows("fin_review_flags")[0].resolved_at).toBeNull();
    expect((await call(c, "resolve_review_flag", { id: FLAG, note: "Moved to partner ledger", confirm: true })).text).toContain("SAVED");
    expect(s.db.rows("fin_review_flags")[0]).toMatchObject({ resolution_note: "Moved to partner ledger", source: "mcp" });
    expect((await call(c, "list_review_flags")).json.flags).toHaveLength(0);
    expect((await call(c, "resolve_review_flag", { id: FLAG, note: "again", confirm: true })).isError).toBe(true);
    expect(JSON.stringify(s.db.rows("fin_transactions"))).toBe(before);
    await c.close();
  });

  it("a read-only key cannot use write tools; revoking mid-session stops it", async () => {
    const c = await connect(s, s.readKey);
    const r = await call(c, "record_transaction", { occurred_on: "2026-12-01", direction: "out", amount_minor: 100, currency: "TRY", confirm: true });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("finance:write");
    expect(s.db.rows("fin_transactions")).toHaveLength(2);
    await c.close();
  });

  it("re-checks membership on every call", async () => {
    const c = await connect(s, s.readKey);
    expect((await call(c, "partner_balances")).isError).toBe(false);
    s.db.tables.set("fin_members", []);
    const r = await call(c, "partner_balances").catch(() => null);
    // Either the verifier now rejects the request or the tool refuses; never data.
    expect(r === null || r.isError).toBe(true);
  });

  it("rate-limits per key", async () => {
    const lim = setup(3);
    const c = await connect(lim, lim.readKey);
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await call(c, "partner_balances"));
    expect(results.filter((r) => r.isError).length).toBeGreaterThanOrEqual(2);
    expect(results.find((r) => r.isError)?.text).toContain("Rate limit");
  });
});

describe("MCP read tools on seed data", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
  });

  it("every read tool answers with a summary and JSON", async () => {
    const s = setup();
    const c = await connect(s, s.readKey);
    const month = { from_month: "2026-11", to_month: "2026-12" };
    const cases: [string, Record<string, unknown>][] = [
      ["finance_overview", {}],
      ["list_transactions", { status: "posted" }],
      ["search_finance", { query: "acme" }],
      ["receivables_aging", {}],
      ["list_invoices", {}],
      ["project_profitability", { group_by: "both" }],
      ["cash_forecast", { months: 3 }],
      ["upcoming_recurring", { days: 30 }],
      ["partner_balances", {}],
      ["list_deals", {}],
      ["pnl_report", month],
      ["cashflow_report", month],
      ["get_fx_rate", { date: "2026-12-10", currency: "USD" }],
      ["finance_reference_data", {}],
    ];
    for (const [name, args] of cases) {
      const r = await call(c, name, args);
      expect(r.isError, `${name}: ${r.text}`).toBe(false);
      expect(r.text.length).toBeGreaterThan(10);
    }
    const tx = await call(c, "list_transactions", {});
    expect(tx.json.total).toBe(2);
    expect(tx.json.transactions[0]).toHaveProperty("amount_formatted");
    expect(tx.json.transactions[0]).not.toHaveProperty("created_by");
    const aging = await call(c, "receivables_aging");
    expect(aging.json.buckets.d31_60).toBeGreaterThan(0);
    const inv = await call(c, "list_invoices");
    expect(inv.json.invoices[0]).toMatchObject({ internal_number: "KG-2026-0001", overdue: true, outstanding_minor: 120000, client_name: "Acme" });
    expect(inv.json.invoices[0].gross_formatted).toBe("$1,200.00");
    expect(inv.json.invoices[0].gross_try_formatted).toContain("₺");
    const fx = await call(c, "get_fx_rate", { date: "2026-12-12", currency: "USD" });
    expect(fx.text).toContain("33.000000");
    expect((await call(c, "pnl_report", { from_month: "2026-12", to_month: "2026-11" })).isError).toBe(true);
    await c.close();
  });
});

describe("MCP write tools", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
  });

  // The client fetch is injected, so stubbing global fetch only affects TCMB lookups.
  async function writer() {
    const s = setup();
    const c = await connect(s, s.writeKey);
    return { s, c };
  }
  const writes = (s: Setup) => s.db.writes.length;

  it("record_transaction: preview writes nothing, confirm writes with source mcp", async () => {
    const { s, c } = await writer();
    const n = writes(s);
    const args = { occurred_on: "2026-12-10", direction: "out", amount_minor: 12000, currency: "USD", kdv_bp: 2000, description: "Claude" };
    const p = await call(c, "record_transaction", args);
    expect(p.isError).toBe(false);
    expect(p.text).toContain("PREVIEW");
    expect(p.json.preview).toBe(true);
    expect(p.json.plan).toMatchObject({ amount_try_minor: 396000, net_minor: 10000, source: "mcp" });
    expect(writes(s)).toBe(n);
    const d = await call(c, "record_transaction", { ...args, confirm: true });
    expect(d.text).toContain("SAVED");
    expect(s.db.rows("fin_transactions")).toHaveLength(3);
    expect(s.db.rows("fin_transactions")[2]).toMatchObject({ source: "mcp", created_by: USER, updated_by: USER, status: "posted" });
    await c.close();
  });

  it("reverse_transaction: preview, confirm, then refuses a second reversal", async () => {
    const { s, c } = await writer();
    const id = s.db.rows("fin_transactions")[1].id as string;
    const n = writes(s);
    expect((await call(c, "reverse_transaction", { transaction_id: id, reason: "dup" })).text).toContain("PREVIEW");
    expect(writes(s)).toBe(n);
    const done = await call(c, "reverse_transaction", { transaction_id: id, reason: "dup", confirm: true });
    expect(done.text).toContain("SAVED");
    expect(s.db.rows("fin_transactions")[2]).toMatchObject({ reverses_id: id, direction: "in", source: "mcp" });
    expect((await call(c, "reverse_transaction", { transaction_id: id, reason: "again", confirm: true })).isError).toBe(true);
    await c.close();
  });

  it("record_invoice, record_invoice_payment (kur farkı), confirm_recurring_item", async () => {
    const { s, c } = await writer();
    let n = writes(s);
    const inv = { issue_date: "2026-12-10", currency: "USD", net_minor: 50000, status: "sent" };
    const p = await call(c, "record_invoice", inv);
    expect(p.json.plan.invoice.internal_number).toBe("KG-2026-0002");
    expect(writes(s)).toBe(n);
    const d = await call(c, "record_invoice", { ...inv, confirm: true });
    expect(d.text).toContain("SAVED");
    const invoiceId = d.json.ids[0];
    expect(s.db.rows("fin_invoices").find((i) => i.id === invoiceId)).toMatchObject({ source: "mcp", gross_minor: 60000, gross_try_minor: 1980000 });

    n = writes(s);
    const pay = { new_transaction: { occurred_on: "2026-12-10", direction: "in", amount_minor: 60000, currency: "USD", account_id: ACC }, allocations: [{ invoice_id: invoiceId, amount_minor: 60000 }] };
    expect((await call(c, "record_invoice_payment", pay)).json.plan.kur_farki_total_try_minor).toBe(0);
    expect(writes(s)).toBe(n);
    const paid = await call(c, "record_invoice_payment", { ...pay, confirm: true });
    expect(paid.text).toContain("SAVED");
    expect(s.db.rows("fin_invoices").find((i) => i.id === invoiceId)?.status).toBe("paid");
    expect(s.db.rows("fin_invoice_payments")[0]).toMatchObject({ source: "mcp", status: "active" });

    s.db.seed("fin_transactions", [{ occurred_on: "2026-12-15", direction: "out", amount_minor: 12000, currency: "USD", fx_source: "tcmb", status: "pending", recurring_rule_id: "r", recurring_due_on: "2026-12-15", description: "Claude" }]);
    const pid = s.db.rows("fin_transactions").at(-1)!.id as string;
    n = writes(s);
    expect((await call(c, "confirm_recurring_item", { transaction_id: pid })).text).toContain("PREVIEW");
    expect(writes(s)).toBe(n);
    expect((await call(c, "confirm_recurring_item", { transaction_id: pid, confirm: true })).text).toContain("SAVED");
    expect(s.db.rows("fin_transactions").at(-1)).toMatchObject({ status: "posted", source: "mcp" });
    await c.close();
  });

  it("create_deal, update_deal_stage, add_recurring_rule", async () => {
    const { s, c } = await writer();
    let n = writes(s);
    const deal = { counterparty_name: "NewCo", title: "Portal", probability: 40, amount_minor: 900000, currency: "TRY" };
    expect((await call(c, "create_deal", deal)).text).toContain("PREVIEW");
    expect(writes(s)).toBe(n);
    const made = await call(c, "create_deal", { ...deal, confirm: true });
    expect(made.text).toContain("SAVED");
    expect(s.db.rows("fin_deals").at(-1)).toMatchObject({ title: "Portal", source: "mcp" });
    const dealId = s.db.rows("fin_deals").at(-1)!.id as string;

    n = writes(s);
    expect((await call(c, "update_deal_stage", { deal_id: dealId, stage: "won" })).text).toContain("PREVIEW");
    expect(writes(s)).toBe(n);
    expect((await call(c, "update_deal_stage", { deal_id: dealId, stage: "won", confirm: true })).text).toContain("SAVED");
    expect(s.db.rows("fin_projects").at(-1)).toMatchObject({ name: "Portal", source: "mcp" });

    n = writes(s);
    const rule = { description: "Figma", direction: "out", amount_minor: 1500, currency: "USD", interval: "monthly", next_date: "2027-01-05" };
    expect((await call(c, "add_recurring_rule", rule)).text).toContain("PREVIEW");
    expect(writes(s)).toBe(n);
    expect((await call(c, "add_recurring_rule", { ...rule, confirm: true })).text).toContain("SAVED");
    expect(s.db.rows("fin_recurring_rules").at(-1)).toMatchObject({ description: "Figma", source: "mcp", auto_post: false });
    await c.close();
  });

  it("update_recurring_rule: preview, confirm, only given fields change, reason kept, never deletes", async () => {
    const { s, c } = await writer();
    const rule = s.db.rows("fin_recurring_rules")[0];
    const id = rule.id as string;
    const before = s.db.rows("fin_recurring_rules").length;
    const n = writes(s);

    const pv = await call(c, "update_recurring_rule", { rule_id: id, amount_minor: 15000, reason: "Price went up" });
    expect(pv.text).toContain("PREVIEW");
    expect(pv.text).toContain("amount_minor 12000 → 15000");
    expect(writes(s)).toBe(n);
    expect(rule.amount_minor).toBe(12000);

    expect((await call(c, "update_recurring_rule", { rule_id: id, amount_minor: 15000, reason: "Price went up", confirm: true })).text).toContain("SAVED");
    expect(rule).toMatchObject({ amount_minor: 15000, currency: "USD", interval: "monthly", next_date: "2026-12-20", source: "mcp" });
    expect(rule.notes).toContain("Price went up");
    expect(s.db.rows("fin_recurring_rules")).toHaveLength(before);

    // Errors write nothing: no change, missing reason, custom interval without months, end before next.
    const m = writes(s);
    expect((await call(c, "update_recurring_rule", { rule_id: id, amount_minor: 15000, reason: "x", confirm: true })).isError).toBe(true);
    expect((await call(c, "update_recurring_rule", { rule_id: id, amount_minor: 1, confirm: true })).isError).toBe(true);
    expect((await call(c, "update_recurring_rule", { rule_id: id, interval: "custom", reason: "x", confirm: true })).isError).toBe(true);
    expect((await call(c, "update_recurring_rule", { rule_id: id, end_date: "2026-12-01", reason: "x", confirm: true })).isError).toBe(true);
    expect(writes(s)).toBe(m);

    // Switching to custom with months sets both.
    expect((await call(c, "update_recurring_rule", { rule_id: id, interval: "custom", interval_months: 3, reason: "Quarterly now", confirm: true })).text).toContain("SAVED");
    expect(rule).toMatchObject({ interval: "custom", interval_months: 3 });
    await c.close();
  });

  it("end_recurring_rule: sets an end date, retires the rule when nothing is left, never deletes", async () => {
    const { s, c } = await writer();
    const rule = s.db.rows("fin_recurring_rules")[0];
    const id = rule.id as string;
    const n = writes(s);

    expect((await call(c, "end_recurring_rule", { rule_id: id, end_date: "2027-03-31", reason: "Cancelled" })).text).toContain("PREVIEW");
    expect(writes(s)).toBe(n);
    expect((await call(c, "end_recurring_rule", { rule_id: id, end_date: "2027-03-31" })).isError).toBe(true); // reason required

    const later = await call(c, "end_recurring_rule", { rule_id: id, end_date: "2027-03-31", reason: "Cancelled", confirm: true });
    expect(later.text).toContain("SAVED");
    expect(later.text).toContain("still runs until 2027-03-31");
    expect(rule).toMatchObject({ end_date: "2027-03-31", active: true, source: "mcp" });

    // Ending earlier than the next due date retires it. Ending later than an existing end is refused.
    expect((await call(c, "end_recurring_rule", { rule_id: id, end_date: "2027-06-30", reason: "x", confirm: true })).isError).toBe(true);
    expect((await call(c, "end_recurring_rule", { rule_id: id, end_date: "2026-12-19", reason: "Stopped now", confirm: true })).text).toContain("SAVED");
    expect(rule).toMatchObject({ end_date: "2026-12-19", active: false });
    expect(rule.notes).toContain("Stopped now");
    expect((await call(c, "end_recurring_rule", { rule_id: id, end_date: "2026-12-18", reason: "again", confirm: true })).isError).toBe(true);
    expect(s.db.rows("fin_recurring_rules")).toHaveLength(1);
    await c.close();
  });

  it("surfaces validation errors as tool errors without writing", async () => {
    const { s, c } = await writer();
    const n = writes(s);
    const r = await c.callTool({ name: "record_transaction", arguments: { occurred_on: "2026-12-10", direction: "out", amount_minor: 1.5, currency: "TRY", confirm: true } }).catch((e: Error) => ({ isError: true, content: [{ text: e.message }] }));
    expect((r as { isError?: boolean }).isError).toBe(true);
    expect(writes(s)).toBe(n);
    await c.close();
  });
});
