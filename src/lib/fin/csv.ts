/** Bank-statement CSV parsing, row mapping and duplicate hashing. Pure. */
import { parseMajor, bigToMinor, parseDecimal } from "./money";
import { isoToDayNumber } from "./fx";
import { nextOccurrence } from "./recurring";

function detectDelimiter(text: string): string {
  let inQuotes = false;
  const counts: Record<string, number> = { ";": 0, ",": 0, "\t": 0 };
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "\n" || ch === "\r")) break;
    else if (!inQuotes && ch in counts) counts[ch]++;
  }
  let best = ",";
  let bestCount = counts[","];
  for (const d of [";", "\t"]) {
    if (counts[d] > bestCount) {
      best = d;
      bestCount = counts[d];
    }
  }
  return best;
}

/**
 * Parse CSV text: strips a BOM, handles quoted fields ("" escapes a quote,
 * delimiters and newlines inside quotes), CRLF/LF/CR, and auto-detects the
 * delimiter (`;` `,` or tab) from the header line. Blank lines are skipped.
 * The first row is the header.
 */
export function parseStatement(text: string): { headers: string[]; rows: string[][] } {
  const src = text.replace(/^\uFEFF/, "");
  const delim = detectDelimiter(src);
  const all: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let wasQuoted = false;
  const endField = () => {
    row.push(wasQuoted ? field : field.trim());
    field = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endField();
    if (row.some((c) => c !== "")) all.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
      wasQuoted = true;
    } else if (ch === delim) endField();
    else if (ch === "\r") {
      if (src[i + 1] === "\n") i++;
      endRow();
    } else if (ch === "\n") endRow();
    else field += ch;
  }
  if (field !== "" || row.length > 0 || wasQuoted) endRow();
  if (all.length === 0) return { headers: [], rows: [] };
  return { headers: all[0], rows: all.slice(1) };
}

export type StatementDateFormat = "DD.MM.YYYY" | "YYYY-MM-DD" | "MM/DD/YYYY";

export type StatementMapping = {
  date: number;
  description: number;
  /** Single signed amount column (+ in, - out). */
  amount?: number;
  /** Separate columns: debit = money out, credit = money in. */
  debit?: number;
  credit?: number;
  dateFormat: StatementDateFormat;
};

export type ParsedRow = {
  /** Index into the rows array passed in (0-based, excludes the header). */
  rowIndex: number;
  date: string | null;
  /** Signed minor units: positive = money in, negative = money out. */
  amountMinor: number | null;
  description: string;
  raw: string[];
  error: string | null;
};

function parseDate(value: string, format: StatementDateFormat): string | null {
  const v = value.trim().split(/\s+/)[0] ?? "";
  let y: string, m: string, d: string;
  let match: RegExpExecArray | null;
  if (format === "DD.MM.YYYY") {
    match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);
    if (!match) return null;
    [, d, m, y] = match;
  } else if (format === "YYYY-MM-DD") {
    match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
    if (!match) return null;
    [, y, m, d] = match;
  } else {
    match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
    if (!match) return null;
    [, m, d, y] = match;
  }
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  try {
    isoToDayNumber(iso);
  } catch {
    return null;
  }
  return iso;
}

function cell(row: string[], idx: number | undefined): string {
  return idx === undefined ? "" : (row[idx] ?? "").trim();
}

/** Map parsed rows to normalised statement lines. Bad rows carry `error` instead of throwing. */
export function mapStatementRows(rows: string[][], mapping: StatementMapping): ParsedRow[] {
  return rows.map((raw, rowIndex) => {
    const description = cell(raw, mapping.description);
    const base = { rowIndex, description, raw };
    const date = parseDate(cell(raw, mapping.date), mapping.dateFormat);
    if (!date) return { ...base, date: null, amountMinor: null, error: `Invalid date "${cell(raw, mapping.date)}"` };
    try {
      let amountMinor: number;
      if (mapping.amount !== undefined) {
        const a = cell(raw, mapping.amount);
        if (a === "") throw new RangeError("Missing amount");
        amountMinor = parseMajor(a);
      } else if (mapping.debit !== undefined || mapping.credit !== undefined) {
        const dRaw = cell(raw, mapping.debit);
        const cRaw = cell(raw, mapping.credit);
        if (dRaw === "" && cRaw === "") throw new RangeError("Missing debit and credit");
        const debit = dRaw === "" ? 0 : Math.abs(parseMajor(dRaw));
        const credit = cRaw === "" ? 0 : Math.abs(parseMajor(cRaw));
        amountMinor = bigToMinor(BigInt(credit) - BigInt(debit));
      } else {
        throw new RangeError("No amount column mapped");
      }
      return { ...base, date, amountMinor, error: null };
    } catch (e) {
      return { ...base, date, amountMinor: null, error: e instanceof Error ? e.message : "Invalid amount" };
    }
  });
}

/** FNV-1a 64-bit of UTF-8 text, hex, 16 chars. Not cryptographic; deterministic. */
function fnv64Hex(text: string): string {
  const MASK = BigInt("0xffffffffffffffff");
  const PRIME = BigInt("0x100000001b3");
  let h = BigInt("0xcbf29ce484222325");
  for (const byte of new TextEncoder().encode(text)) {
    h ^= BigInt(byte);
    h = (h * PRIME) & MASK;
  }
  return h.toString(16).padStart(16, "0");
}

/**
 * Deterministic duplicate-detection hash (FNV-1a 64-bit, hex, 16 chars; not
 * cryptographic) of `date|amountMinor|description|accountId`. The description
 * is lower-cased with whitespace collapsed so cosmetic differences still match.
 */
export function importHash(r: { date: string; amountMinor: number; description: string; accountId: string }): string {
  const text = [r.date, String(r.amountMinor), r.description.toLowerCase().replace(/\s+/g, " ").trim(), r.accountId].join("|");
  return fnv64Hex(text);
}

// ---------------------------------------------------------------------------
// KaguOS format (second import format, docs/finance-v2/IMPORT.md)
// ---------------------------------------------------------------------------

export const KAGU_COLUMNS = [
  "date",
  "vendor",
  "description",
  "amount",
  "currency",
  "direction",
  "category",
  "type",
  "interval",
  "next_charge",
  "receipt_number",
  "invoice_number",
  "payment_method",
  "source_account",
  "notes",
] as const;
export type KaguColumn = (typeof KAGU_COLUMNS)[number];

/** True when the header is exactly the 15 KaguOS columns (any order, any case, trimmed). */
export function isKaguFormat(headers: string[]): boolean {
  const norm = headers.map((h) => h.trim().toLowerCase());
  if (norm.length !== KAGU_COLUMNS.length) return false;
  const set = new Set(norm);
  return set.size === KAGU_COLUMNS.length && KAGU_COLUMNS.every((c) => set.has(c));
}

/** Reorder parsed rows into canonical KAGU_COLUMNS order (15 cells each). Call only when isKaguFormat. */
export function kaguRowsFromParsed(headers: string[], rows: string[][]): string[][] {
  const norm = headers.map((h) => h.trim().toLowerCase());
  const idx = KAGU_COLUMNS.map((c) => norm.indexOf(c));
  return rows.map((r) => idx.map((i) => (r[i] ?? "").trim()));
}

export type KaguRefs = {
  accounts: { id: string; name: string; currency: string; archived_at?: string | null }[];
  categories: { id: string; name: string; slug: string | null; kind: string; archived_at?: string | null }[];
  counterparties: { id: string; name: string; archived_at?: string | null }[];
  /** Active recurring rules only. */
  rules: {
    description: string;
    direction: string;
    amount_minor: number;
    currency: string;
    interval: string;
    interval_months: number;
    counterparty_id: string | null;
  }[];
};

export type KaguRecurring = { interval: "monthly" | "yearly" | "custom"; intervalMonths: number; nextDate: string };

export type KaguMapped = {
  date: string;
  vendor: string;
  description: string | null;
  amountMinor: number;
  currency: string;
  direction: "in" | "out";
  categoryId: string | null;
  counterpartyId: string | null;
  newVendor: boolean;
  accountId: string;
  receiptNumber: string | null;
  invoiceNumber: string | null;
  paymentMethod: string | null;
  notes: string | null;
  recurring: KaguRecurring | null;
  /** Human-readable de-dup key ("rcpt:..." or "dvac:..."). */
  dedupeKey: string;
  /** fnv64 hex of dedupeKey; stored in fin_transactions.import_hash. */
  hash: string;
  warnings: string[];
};

export type KaguStatus = "ready" | "warning" | "duplicate_existing" | "duplicate_file" | "error";

export type KaguRowPlan = {
  rowIndex: number;
  status: KaguStatus;
  error: string | null;
  mapped: KaguMapped | null;
  /** A recurring row whose rule already exists (in KaguOS or earlier in the file). */
  ruleExists: boolean;
};

function parseKaguDate(v: string): string | null {
  const s = v.trim();
  let iso: string;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) iso = s;
  else {
    m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
    if (!m) return null;
    iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  try {
    isoToDayNumber(iso);
  } catch {
    return null;
  }
  return iso;
}

/** "1234.56" / "17000" / "20" / "-5.5" -> signed minor units, exact. Throws RangeError otherwise. */
export function parseKaguAmount(v: string): number {
  const s = v.trim();
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new RangeError(`Invalid amount "${v}": use digits with "." for decimals, max 2, no thousands separator`);
  const { digits, scale } = parseDecimal(`${m[2]}${m[3] ? "." + m[3] : ""}`, 2);
  let minor = digits * BigInt(10) ** BigInt(2 - scale);
  if (m[1] === "-") minor = -minor;
  return bigToMinor(minor);
}

function parseKaguInterval(v: string): { interval: "monthly" | "yearly" | "custom"; intervalMonths: number } | null {
  const s = v.trim().toLowerCase().replace(/\s+/g, " ");
  if (s === "monthly") return { interval: "monthly", intervalMonths: 1 };
  if (s === "yearly" || s === "annual" || s === "annually") return { interval: "yearly", intervalMonths: 12 };
  if (s === "quarterly") return { interval: "custom", intervalMonths: 3 };
  const m = /^every (\d{1,3}) months?$/.exec(s);
  if (m) {
    const n = Number(m[1]);
    if (n < 1 || n > 120) return null;
    if (n === 1) return { interval: "monthly", intervalMonths: 1 };
    if (n === 12) return { interval: "yearly", intervalMonths: 12 };
    return { interval: "custom", intervalMonths: n };
  }
  return null;
}

const normName = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const cap = (s: string, n: number): string | null => {
  const t = s.trim();
  return t === "" ? null : t.slice(0, n);
};

/** The de-dup key of the KaguOS format: receipt number, else date + vendor + amount + currency. */
export function kaguDedupeKey(r: {
  receiptNumber: string | null;
  date: string;
  vendor: string;
  amountMinor: number;
  currency: string;
}): string {
  if (r.receiptNumber) return `rcpt:${r.receiptNumber.trim().toUpperCase()}`;
  return `dvac:${r.date}|${normName(r.vendor)}|${r.amountMinor}|${r.currency}`;
}

/** Hash stored in import_hash for a de-dup key. */
export function kaguDedupeHash(key: string): string {
  return fnv64Hex(key);
}

function ruleSig(r: { counterpartyKey: string; amountMinor: number; currency: string; interval: string; months: number }) {
  return `${r.counterpartyKey}|${r.amountMinor}|${r.currency}|${r.interval}|${r.months}`;
}

/** Map one canonical 15-cell row. Returns the mapped row or a reason it cannot be imported. */
export function mapKaguRow(raw: string[], refs: KaguRefs): { mapped: KaguMapped } | { error: string } {
  const c = (name: KaguColumn) => (raw[KAGU_COLUMNS.indexOf(name)] ?? "").trim();
  const warnings: string[] = [];

  const date = parseKaguDate(c("date"));
  if (!date) return { error: `Invalid date "${c("date")}" (use YYYY-MM-DD or DD.MM.YYYY)` };

  let signed: number;
  try {
    signed = parseKaguAmount(c("amount"));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Invalid amount" };
  }
  if (signed === 0) return { error: "Amount must not be zero" };

  const dirRaw = c("direction").toLowerCase();
  let direction: "in" | "out";
  if (dirRaw === "") {
    if (signed > 0) return { error: "Direction is required (in or out) for a positive amount" };
    direction = "out";
  } else if (dirRaw === "in" || dirRaw === "income") direction = "in";
  else if (dirRaw === "out" || dirRaw === "expense") direction = "out";
  else if (dirRaw === "transfer") return { error: "Transfers are not supported in this format" };
  else return { error: `Unknown direction "${c("direction")}" (use in, out, income or expense)` };
  if (dirRaw !== "" && signed < 0) return { error: "Negative amount: leave direction empty or use a positive amount" };
  const amountMinor = Math.abs(signed);

  const currencyRaw = c("currency");
  const currency = currencyRaw === "" ? "TRY" : currencyRaw.toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { error: `Invalid currency "${currencyRaw}"` };

  const catRaw = c("category");
  let categoryId: string | null = null;
  if (catRaw !== "") {
    const want = normName(catRaw);
    const kinds = direction === "in" ? ["income", "equity"] : ["expense", "equity"];
    const hit = refs.categories.find(
      (x) => !x.archived_at && kinds.includes(x.kind) && (normName(x.name) === want || (x.slug ?? "").toLowerCase() === want)
    );
    if (hit) categoryId = hit.id;
    else warnings.push(`Category "${catRaw}" not found; left empty`);
  }

  const vendor = (cap(c("vendor"), 200) ?? "").replace(/\s+/g, " ");
  let counterpartyId: string | null = null;
  let newVendor = false;
  if (vendor !== "") {
    const want = normName(vendor);
    const matches = refs.counterparties.filter((x) => normName(x.name) === want);
    const hit = matches.find((x) => !x.archived_at) ?? matches[0];
    if (hit) counterpartyId = hit.id;
    else newVendor = true;
  }

  const accRaw = c("source_account");
  const live = refs.accounts.filter((a) => !a.archived_at);
  let account: KaguRefs["accounts"][number] | undefined;
  if (accRaw !== "") {
    account = live.find((a) => normName(a.name) === normName(accRaw));
    if (!account) return { error: `Unknown account "${accRaw}"` };
  } else {
    account = live.find((a) => a.currency === currency) ?? live.find((a) => a.currency === "TRY");
    if (!account) return { error: "No account available for this row" };
  }

  const description = cap(c("description"), 1000) ?? (vendor !== "" ? vendor : null);
  const receiptNumber = cap(c("receipt_number"), 200);

  const typeRaw = c("type").toLowerCase().replace(/\s+/g, " ");
  let recurring: KaguRecurring | null = null;
  if (["", "one_off", "one-off", "one off", "single"].includes(typeRaw)) {
    // a plain transaction
  } else if (typeRaw === "recurring" || typeRaw === "subscription") {
    const iv = parseKaguInterval(c("interval"));
    if (!iv) return { error: `Unknown interval "${c("interval")}" (monthly, yearly, quarterly, every N months)` };
    let nextDate: string;
    const ncRaw = c("next_charge");
    if (ncRaw !== "") {
      const nc = parseKaguDate(ncRaw);
      if (!nc) return { error: `Invalid next_charge "${ncRaw}"` };
      nextDate = nc;
    } else {
      const n = nextOccurrence({ interval: iv.interval, interval_months: iv.intervalMonths, anchor_day: null, next_date: date }, date);
      if (!n) return { error: "Could not compute next_charge" };
      nextDate = n;
    }
    recurring = { ...iv, nextDate };
  } else return { error: `Unknown type "${c("type")}" (one_off or recurring)` };

  const dedupeKey = kaguDedupeKey({ receiptNumber, date, vendor, amountMinor, currency });
  return {
    mapped: {
      date,
      vendor,
      description,
      amountMinor,
      currency,
      direction,
      categoryId,
      counterpartyId,
      newVendor,
      accountId: account.id,
      receiptNumber,
      invoiceNumber: cap(c("invoice_number"), 200),
      paymentMethod: cap(c("payment_method"), 200),
      notes: cap(c("notes"), 1000),
      recurring,
      dedupeKey,
      hash: kaguDedupeHash(dedupeKey),
      warnings,
    },
  };
}

/**
 * Plan a whole KaguOS-format file: map every row, then mark duplicates
 * (already in KaguOS = hash in `existing`; earlier in this file = same key) and
 * recurring rules that already exist. Pure; the server re-runs it on import.
 */
export function planKaguImport(rows: string[][], refs: KaguRefs, existing: ReadonlySet<string>): KaguRowPlan[] {
  const seen = new Set<string>();
  const existingRules = new Set(
    refs.rules.map((r) => ruleSig({ counterpartyKey: r.counterparty_id ?? "", amountMinor: r.amount_minor, currency: r.currency, interval: r.interval, months: r.interval_months }))
  );
  const existingRuleByDesc = new Set(
    refs.rules.map((r) => ruleSig({ counterpartyKey: `d:${normName(r.description)}`, amountMinor: r.amount_minor, currency: r.currency, interval: r.interval, months: r.interval_months }))
  );
  const fileRules = new Set<string>();

  return rows.map((raw, rowIndex) => {
    const res = mapKaguRow(raw, refs);
    if ("error" in res) return { rowIndex, status: "error", error: res.error, mapped: null, ruleExists: false };
    const m = res.mapped;
    if (existing.has(m.hash)) return { rowIndex, status: "duplicate_existing", error: null, mapped: m, ruleExists: false };
    if (seen.has(m.dedupeKey)) return { rowIndex, status: "duplicate_file", error: null, mapped: m, ruleExists: false };
    seen.add(m.dedupeKey);

    let ruleExists = false;
    if (m.recurring) {
      const cpKey = m.counterpartyId ?? `v:${normName(m.vendor)}`;
      const base = { amountMinor: m.amountMinor, currency: m.currency, interval: m.recurring.interval, months: m.recurring.intervalMonths };
      const sigs = [
        ruleSig({ counterpartyKey: m.counterpartyId ?? "\u0000none", ...base }),
        ruleSig({ counterpartyKey: `d:${normName(m.description ?? m.vendor)}`, ...base }),
      ];
      const fileSig = ruleSig({ counterpartyKey: cpKey, ...base });
      ruleExists =
        (m.counterpartyId !== null && existingRules.has(sigs[0])) || existingRuleByDesc.has(sigs[1]) || fileRules.has(fileSig);
      fileRules.add(fileSig);
    }
    return { rowIndex, status: m.warnings.length > 0 ? "warning" : "ready", error: null, mapped: m, ruleExists };
  });
}
