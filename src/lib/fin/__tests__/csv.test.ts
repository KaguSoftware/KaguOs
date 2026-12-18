import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  KAGU_COLUMNS,
  importHash,
  isKaguFormat,
  kaguDedupeHash,
  kaguDedupeKey,
  kaguRowsFromParsed,
  mapKaguRow,
  mapStatementRows,
  parseKaguAmount,
  parseStatement,
  planKaguImport,
  type KaguRefs,
} from "../csv";

describe("parseStatement", () => {
  it("parses comma CSV with CRLF and BOM", () => {
    const r = parseStatement("﻿Date,Amount,Desc\r\n2026-12-14,100.50,Coffee\r\n2026-12-15,-20,Tea\r\n");
    expect(r.headers).toEqual(["Date", "Amount", "Desc"]);
    expect(r.rows).toEqual([["2026-12-14", "100.50", "Coffee"], ["2026-12-15", "-20", "Tea"]]);
  });
  it("auto-detects semicolons (Turkish banks) with comma decimals", () => {
    const r = parseStatement("Tarih;Tutar;Açıklama\n14.12.2026;1.234,56;Havale\n");
    expect(r.rows).toEqual([["14.12.2026", "1.234,56", "Havale"]]);
  });
  it("auto-detects tabs", () => {
    expect(parseStatement("a\tb\n1\t2").rows).toEqual([["1", "2"]]);
  });
  it("quoted fields: delimiters, doubled quotes, newlines inside", () => {
    const r = parseStatement('d,a,desc\n2026-01-01,5,"Hello, ""World""\nline2"\n');
    expect(r.rows).toEqual([["2026-01-01", "5", 'Hello, "World"\nline2']]);
  });
  it("a semicolon inside quotes does not change the delimiter", () => {
    const r = parseStatement('"a;b",c\n1,2');
    expect(r.headers).toEqual(["a;b", "c"]);
  });
  it("skips blank lines, handles missing trailing newline, trims", () => {
    const r = parseStatement("a,b\n\n 1 , 2 \n\n3,4");
    expect(r.rows).toEqual([["1", "2"], ["3", "4"]]);
  });
  it("empty trailing fields and empty input", () => {
    expect(parseStatement("a,b,c\n1,,\n").rows).toEqual([["1", "", ""]]);
    expect(parseStatement("")).toEqual({ headers: [], rows: [] });
  });
  it("handles lone CR line endings", () => {
    expect(parseStatement("a,b\r1,2\r3,4").rows).toEqual([["1", "2"], ["3", "4"]]);
  });
});

describe("mapStatementRows", () => {
  it("single signed amount, TR dates", () => {
    const rows = [["14.12.2026", "1.234,56", "Havale"], ["15.12.2026", "-50,00", "Kafe"]];
    const out = mapStatementRows(rows, { date: 0, amount: 1, description: 2, dateFormat: "DD.MM.YYYY" });
    expect(out.map((r) => [r.date, r.amountMinor, r.description, r.error])).toEqual([
      ["2026-12-14", 123456, "Havale", null],
      ["2026-12-15", -5000, "Kafe", null],
    ]);
    expect(out[0].raw).toBe(rows[0]);
    expect(out[1].rowIndex).toBe(1);
  });
  it("debit/credit columns: credit in (+), debit out (-)", () => {
    const rows = [["2026-01-02", "", "100.00", "Salary"], ["2026-01-03", "25.50", "", "Shop"], ["2026-01-04", "-5", "", "Neg debit"]];
    const out = mapStatementRows(rows, { date: 0, debit: 1, credit: 2, description: 3, dateFormat: "YYYY-MM-DD" });
    expect(out.map((r) => r.amountMinor)).toEqual([10000, -2550, -500]);
  });
  it("MM/DD/YYYY", () => {
    const out = mapStatementRows([["12/31/2026", "1", "x"]], { date: 0, amount: 1, description: 2, dateFormat: "MM/DD/YYYY" });
    expect(out[0].date).toBe("2026-12-31");
  });
  it("per-row errors, no throws", () => {
    const rows = [["31.02.2026", "1", "bad date"], ["01.01.2026", "abc", "bad amt"], ["01.01.2026", "", "no amt"], ["01.01.2026", "5", "ok"]];
    const out = mapStatementRows(rows, { date: 0, amount: 1, description: 2, dateFormat: "DD.MM.YYYY" });
    expect(out.map((r) => r.error !== null)).toEqual([true, true, true, false]);
    expect(out[0].date).toBeNull();
    expect(out[1].amountMinor).toBeNull();
    expect(out[3].amountMinor).toBe(500);
  });
  it("date with time suffix and short rows", () => {
    const out = mapStatementRows([["14.12.2026 10:30:00", "5"]], { date: 0, amount: 1, description: 2, dateFormat: "DD.MM.YYYY" });
    expect(out[0].date).toBe("2026-12-14");
    expect(out[0].description).toBe("");
  });
  it("errors when no amount columns mapped", () => {
    const out = mapStatementRows([["2026-01-01", "x"]], { date: 0, description: 1, dateFormat: "YYYY-MM-DD" });
    expect(out[0].error).toMatch(/amount/i);
  });
  it("rejects wrong date format for the declared format", () => {
    const out = mapStatementRows([["2026-01-01", "1", "x"]], { date: 0, amount: 1, description: 2, dateFormat: "DD.MM.YYYY" });
    expect(out[0].error).toMatch(/date/i);
  });
});

describe("importHash", () => {
  const base = { date: "2026-12-14", amountMinor: 123456, description: "Havale", accountId: "acc-1" };
  it("is stable and 16 hex chars", () => {
    expect(importHash(base)).toBe(importHash({ ...base }));
    expect(importHash(base)).toMatch(/^[0-9a-f]{16}$/);
  });
  it("normalises case and whitespace in the description", () => {
    expect(importHash(base)).toBe(importHash({ ...base, description: "  HAVALE " }));
  });
  it("differs when any field differs", () => {
    const h = importHash(base);
    expect(importHash({ ...base, date: "2026-12-15" })).not.toBe(h);
    expect(importHash({ ...base, amountMinor: 123457 })).not.toBe(h);
    expect(importHash({ ...base, description: "Eft" })).not.toBe(h);
    expect(importHash({ ...base, accountId: "acc-2" })).not.toBe(h);
  });
  it("handles unicode", () => {
    expect(importHash({ ...base, description: "Açıklama ₺" })).toMatch(/^[0-9a-f]{16}$/);
  });
});

// ---------------------------------------------------------------------------
// KaguOS format
// ---------------------------------------------------------------------------

const refs: KaguRefs = {
  accounts: [
    { id: "acc-try", name: "Main TRY", currency: "TRY" },
    { id: "acc-eur", name: "Euro Account", currency: "EUR" },
    { id: "acc-old", name: "Old", currency: "USD", archived_at: "2026-01-01" },
  ],
  categories: [
    { id: "cat-office", name: "Office", slug: "office", kind: "expense" },
    { id: "cat-cons", name: "Consulting", slug: "consulting", kind: "income" },
    { id: "cat-eq", name: "Partner Capital", slug: "partner-capital", kind: "equity" },
  ],
  counterparties: [{ id: "cp-migros", name: "Migros", archived_at: null }],
  rules: [],
};

function row(over: Partial<Record<(typeof KAGU_COLUMNS)[number], string>> = {}): string[] {
  const base: Record<string, string> = {
    date: "2026-12-10",
    vendor: "Migros",
    description: "Supplies",
    amount: "842.50",
    currency: "TRY",
    direction: "out",
    category: "Office",
    type: "",
    interval: "",
    next_charge: "",
    receipt_number: "",
    invoice_number: "",
    payment_method: "",
    source_account: "",
    notes: "",
    ...over,
  };
  return KAGU_COLUMNS.map((c) => base[c]);
}

describe("isKaguFormat / kaguRowsFromParsed", () => {
  const header = KAGU_COLUMNS.join(",");
  it("detects the exact header, any case, any order, trimmed", () => {
    expect(isKaguFormat([...KAGU_COLUMNS])).toBe(true);
    expect(isKaguFormat([...KAGU_COLUMNS].reverse().map((h) => ` ${h.toUpperCase()} `))).toBe(true);
  });
  it("rejects bank statements, missing, extra and duplicate columns", () => {
    expect(isKaguFormat(["Date", "Amount", "Description"])).toBe(false);
    expect(isKaguFormat(KAGU_COLUMNS.slice(1) as unknown as string[])).toBe(false);
    expect(isKaguFormat([...KAGU_COLUMNS, "extra"])).toBe(false);
    expect(isKaguFormat([...KAGU_COLUMNS.slice(0, 14), "date"])).toBe(false);
  });
  it("reorders cells into canonical order", () => {
    const p = parseStatement(`amount,date,${KAGU_COLUMNS.filter((c) => c !== "amount" && c !== "date").join(",")}\n5,2026-01-02${",".repeat(13)}\n`);
    expect(isKaguFormat(p.headers)).toBe(true);
    const [r] = kaguRowsFromParsed(p.headers, p.rows);
    expect(r[0]).toBe("2026-01-02");
    expect(r[3]).toBe("5");
    expect(r).toHaveLength(15);
    expect(parseStatement(header).headers).toHaveLength(15);
  });
  it("the shipped template parses and maps with no errors", () => {
    const p = parseStatement(readFileSync("public/finance-import-template.csv", "utf8"));
    expect(isKaguFormat(p.headers)).toBe(true);
    const plan = planKaguImport(kaguRowsFromParsed(p.headers, p.rows), { ...refs, counterparties: [] }, new Set());
    expect(plan).toHaveLength(3);
    expect(plan.map((x) => x.error)).toEqual([null, null, null]);
    expect(plan[2].mapped?.recurring).toEqual({ interval: "monthly", intervalMonths: 1, nextDate: "2027-01-01" });
  });
});

describe("parseKaguAmount", () => {
  it("parses exactly, no floats", () => {
    expect(parseKaguAmount("1234.56")).toBe(123456);
    expect(parseKaguAmount("17000")).toBe(1700000);
    expect(parseKaguAmount("20")).toBe(2000);
    expect(parseKaguAmount("0.1")).toBe(10);
    expect(parseKaguAmount("-5.5")).toBe(-550);
    expect(parseKaguAmount("90071992547409.91")).toBe(9007199254740991);
  });
  it("rejects thousands separators, commas, 3 decimals, junk", () => {
    for (const bad of ["1,234.56", "1.234,56", "12,5", "1.234", "1.", ".5", "abc", "", "1e3", "+5", "1 000"]) {
      expect(() => parseKaguAmount(bad)).toThrow(RangeError);
    }
  });
  it("rejects amounts beyond the safe integer range", () => {
    expect(() => parseKaguAmount("90071992547409.92")).toThrow();
  });
});

describe("mapKaguRow column rules", () => {
  const ok = (r: string[]) => {
    const x = mapKaguRow(r, refs);
    if ("error" in x) throw new Error(x.error);
    return x.mapped;
  };
  const err = (r: string[]) => {
    const x = mapKaguRow(r, refs);
    return "error" in x ? x.error : null;
  };

  it("maps a plain one-off row", () => {
    const m = ok(row());
    expect(m).toMatchObject({
      date: "2026-12-10",
      amountMinor: 84250,
      currency: "TRY",
      direction: "out",
      categoryId: "cat-office",
      counterpartyId: "cp-migros",
      newVendor: false,
      accountId: "acc-try",
      description: "Supplies",
      recurring: null,
      warnings: [],
    });
  });
  it("dates: ISO and DD.MM.YYYY; invalid is an error", () => {
    expect(ok(row({ date: "05.03.2026" })).date).toBe("2026-03-05");
    expect(err(row({ date: "2026-02-30" }))).toMatch(/Invalid date/);
    expect(err(row({ date: "12/31/2026" }))).toMatch(/Invalid date/);
    expect(err(row({ date: "" }))).toMatch(/Invalid date/);
  });
  it("direction aliases, case-insensitive; transfer and unknown are errors", () => {
    for (const [d, want] of [["IN", "in"], ["Income", "in"], ["out", "out"], ["EXPENSE", "out"]] as const) {
      expect(ok(row({ direction: d })).direction).toBe(want);
    }
    expect(err(row({ direction: "transfer" }))).toMatch(/not supported/);
    expect(err(row({ direction: "sideways" }))).toMatch(/Unknown direction/);
  });
  it("negative amount with empty direction is out (absolute value); positive empty direction errors", () => {
    const m = ok(row({ direction: "", amount: "-20" }));
    expect(m.direction).toBe("out");
    expect(m.amountMinor).toBe(2000);
    expect(err(row({ direction: "", amount: "20" }))).toMatch(/Direction is required/);
    expect(err(row({ direction: "in", amount: "-20" }))).toMatch(/Negative amount/);
    expect(err(row({ amount: "0" }))).toMatch(/zero/);
    expect(err(row({ amount: "1,5" }))).toMatch(/Invalid amount/);
  });
  it("currency: uppercased, blank is TRY, invalid errors", () => {
    expect(ok(row({ currency: "eur" })).currency).toBe("EUR");
    expect(ok(row({ currency: "" })).currency).toBe("TRY");
    expect(err(row({ currency: "EURO" }))).toMatch(/Invalid currency/);
  });
  it("category: by name or slug, kind-compatible; no match warns and leaves null", () => {
    expect(ok(row({ category: "office" })).categoryId).toBe("cat-office");
    expect(ok(row({ category: "partner-capital" })).categoryId).toBe("cat-eq");
    expect(ok(row({ category: "Consulting", direction: "in" })).categoryId).toBe("cat-cons");
    const wrongKind = ok(row({ category: "Consulting", direction: "out" }));
    expect(wrongKind.categoryId).toBeNull();
    expect(wrongKind.warnings[0]).toMatch(/not found/);
    expect(ok(row({ category: "" })).warnings).toEqual([]);
  });
  it("vendor: case-insensitive match, else marked new; blank vendor has no counterparty", () => {
    expect(ok(row({ vendor: "  MIGROS " })).counterpartyId).toBe("cp-migros");
    const n = ok(row({ vendor: "Brand New Co" }));
    expect(n.newVendor).toBe(true);
    expect(n.counterpartyId).toBeNull();
    expect(ok(row({ vendor: "" })).newVendor).toBe(false);
  });
  it("description falls back to the vendor", () => {
    expect(ok(row({ description: "" })).description).toBe("Migros");
    expect(ok(row({ description: "", vendor: "" })).description).toBeNull();
  });
  it("source_account: by name; blank picks matching currency, else TRY; unknown and none are errors", () => {
    expect(ok(row({ source_account: "euro account" })).accountId).toBe("acc-eur");
    expect(ok(row({ currency: "EUR" })).accountId).toBe("acc-eur");
    expect(ok(row({ currency: "USD" })).accountId).toBe("acc-try");
    expect(err(row({ source_account: "Old" }))).toMatch(/Unknown account/);
    expect(err(row({ source_account: "Nope" }))).toMatch(/Unknown account/);
    expect(mapKaguRow(row(), { ...refs, accounts: [] })).toEqual({ error: "No account available for this row" });
  });
  it("text columns: trimmed, empty to null, capped", () => {
    const m = ok(row({ receipt_number: " R1 ", invoice_number: "", payment_method: "x".repeat(300), notes: "n".repeat(1500) }));
    expect(m.receiptNumber).toBe("R1");
    expect(m.invoiceNumber).toBeNull();
    expect(m.paymentMethod).toHaveLength(200);
    expect(m.notes).toHaveLength(1000);
  });
  it("type: one-off aliases make no rule; unknown type errors", () => {
    for (const t of ["", "one_off", "one-off", "Single"]) expect(ok(row({ type: t })).recurring).toBeNull();
    expect(err(row({ type: "weekly" }))).toMatch(/Unknown type/);
  });
  it("recurring: monthly, yearly, quarterly (custom 3), every N months", () => {
    const rec = (interval: string, next = "2027-01-05") => ok(row({ type: "recurring", interval, next_charge: next })).recurring;
    expect(rec("monthly")).toEqual({ interval: "monthly", intervalMonths: 1, nextDate: "2027-01-05" });
    expect(rec("Yearly")).toEqual({ interval: "yearly", intervalMonths: 12, nextDate: "2027-01-05" });
    expect(rec("quarterly")).toEqual({ interval: "custom", intervalMonths: 3, nextDate: "2027-01-05" });
    expect(rec("every 2 months")).toEqual({ interval: "custom", intervalMonths: 2, nextDate: "2027-01-05" });
    expect(rec("every 1 month")?.interval).toBe("monthly");
    expect(ok(row({ type: "subscription", interval: "monthly", next_charge: "05.01.2027" })).recurring?.nextDate).toBe("2027-01-05");
  });
  it("recurring: blank next_charge is computed from the row date; bad interval / next_charge error", () => {
    expect(ok(row({ type: "recurring", interval: "monthly", date: "2026-12-31" })).recurring?.nextDate).toBe("2027-01-31");
    expect(ok(row({ type: "recurring", interval: "quarterly", date: "2026-11-30" })).recurring?.nextDate).toBe("2027-02-28");
    expect(err(row({ type: "recurring", interval: "weekly" }))).toMatch(/Unknown interval/);
    expect(err(row({ type: "recurring", interval: "" }))).toMatch(/Unknown interval/);
    expect(err(row({ type: "recurring", interval: "every 0 months" }))).toMatch(/Unknown interval/);
    expect(err(row({ type: "recurring", interval: "monthly", next_charge: "soon" }))).toMatch(/Invalid next_charge/);
  });
});

describe("KaguOS de-dup keys", () => {
  it("receipt number wins: trimmed and uppercased", () => {
    expect(kaguDedupeKey({ receiptNumber: " ab-12 ", date: "2026-01-01", vendor: "X", amountMinor: 5, currency: "TRY" })).toBe("rcpt:AB-12");
  });
  it("without a receipt: date|vendor (lower, collapsed)|amount_minor|currency", () => {
    expect(kaguDedupeKey({ receiptNumber: null, date: "2026-01-01", vendor: "  Acme   GmbH ", amountMinor: 123456, currency: "EUR" })).toBe(
      "dvac:2026-01-01|acme gmbh|123456|EUR"
    );
  });
  it("hash is a deterministic 16-char hex of the key", () => {
    expect(kaguDedupeHash("rcpt:A")).toMatch(/^[0-9a-f]{16}$/);
    expect(kaguDedupeHash("rcpt:A")).toBe(kaguDedupeHash("rcpt:A"));
    expect(kaguDedupeHash("rcpt:A")).not.toBe(kaguDedupeHash("rcpt:B"));
  });
  it("mapped rows carry key + hash; case/space variants collide", () => {
    const a = mapKaguRow(row({ vendor: "Acme  GmbH" }), refs);
    const b = mapKaguRow(row({ vendor: "acme gmbh", description: "other text" }), refs);
    if ("error" in a || "error" in b) throw new Error("unexpected");
    expect(a.mapped.hash).toBe(b.mapped.hash);
    const r1 = mapKaguRow(row({ receipt_number: "r-1", amount: "1" }), refs);
    const r2 = mapKaguRow(row({ receipt_number: "R-1", amount: "999", date: "2026-01-01" }), refs);
    if ("error" in r1 || "error" in r2) throw new Error("unexpected");
    expect(r1.mapped.hash).toBe(r2.mapped.hash);
  });
});

describe("planKaguImport", () => {
  it("marks duplicates in KaguOS and earlier in the file; errors never register as seen", () => {
    const a = row({ receipt_number: "R1" });
    const hashR1 = kaguDedupeHash("rcpt:R1");
    const plan = planKaguImport(
      [
        row({ amount: "bad" }),
        row({ vendor: "Solo", amount: "10" }),
        row({ vendor: "solo", amount: "10" }),
        a,
        row({ receipt_number: "r1", amount: "77" }),
        row({ category: "Nope", vendor: "Other" }),
      ],
      refs,
      new Set([hashR1])
    );
    expect(plan.map((p) => p.status)).toEqual(["error", "ready", "duplicate_file", "duplicate_existing", "duplicate_existing", "warning"]);
    expect(plan[0].error).toMatch(/Invalid amount/);
  });
  it("same key with a different currency or amount is not a duplicate", () => {
    const plan = planKaguImport([row({ vendor: "V", amount: "10" }), row({ vendor: "V", amount: "10.01" }), row({ vendor: "V", amount: "10", currency: "EUR" })], refs, new Set());
    expect(plan.map((p) => p.status)).toEqual(["ready", "ready", "ready"]);
  });
  it("recurring: an existing active rule (same counterparty, amount, currency, interval) is not duplicated", () => {
    const rule = { description: "Whatever", direction: "out", amount_minor: 84250, currency: "TRY", interval: "monthly", interval_months: 1, counterparty_id: "cp-migros" };
    const rec = (over = {}) => row({ type: "recurring", interval: "monthly", next_charge: "2027-01-01", ...over });
    const plan = planKaguImport([rec()], { ...refs, rules: [rule] }, new Set());
    expect(plan[0].ruleExists).toBe(true);
    const diffInterval = planKaguImport([rec({ interval: "yearly" })], { ...refs, rules: [rule] }, new Set());
    expect(diffInterval[0].ruleExists).toBe(false);
    const diffAmount = planKaguImport([rec({ amount: "1" })], { ...refs, rules: [rule] }, new Set());
    expect(diffAmount[0].ruleExists).toBe(false);
  });
  it("recurring: matches an existing rule by description when the vendor is new", () => {
    const rule = { description: "Figma seats", direction: "out", amount_minor: 1500, currency: "USD", interval: "monthly", interval_months: 1, counterparty_id: null };
    const plan = planKaguImport(
      [row({ vendor: "Figma", description: "figma  seats", amount: "15", currency: "USD", type: "recurring", interval: "monthly" })],
      { ...refs, rules: [rule] },
      new Set()
    );
    expect(plan[0].ruleExists).toBe(true);
  });
  it("recurring: a second identical rule in the same file reports 'exists'", () => {
    const a = row({ vendor: "Zed", amount: "5", type: "recurring", interval: "monthly", date: "2026-11-01" });
    const b = row({ vendor: "Zed", amount: "5", type: "recurring", interval: "monthly", date: "2026-12-01" });
    const plan = planKaguImport([a, b], refs, new Set());
    expect(plan.map((p) => [p.status, p.ruleExists])).toEqual([["ready", false], ["ready", true]]);
  });
});
