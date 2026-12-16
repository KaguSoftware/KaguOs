/** Bank-statement CSV parsing, row mapping and duplicate hashing. Pure. */
import { parseMajor, bigToMinor } from "./money";
import { isoToDayNumber } from "./fx";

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

/**
 * Deterministic duplicate-detection hash (FNV-1a 64-bit, hex, 16 chars; not
 * cryptographic) of `date|amountMinor|description|accountId`. The description
 * is lower-cased with whitespace collapsed so cosmetic differences still match.
 */
export function importHash(r: { date: string; amountMinor: number; description: string; accountId: string }): string {
  const text = [r.date, String(r.amountMinor), r.description.toLowerCase().replace(/\s+/g, " ").trim(), r.accountId].join("|");
  const MASK = BigInt("0xffffffffffffffff");
  const PRIME = BigInt("0x100000001b3");
  let h = BigInt("0xcbf29ce484222325");
  for (const byte of new TextEncoder().encode(text)) {
    h ^= BigInt(byte);
    h = (h * PRIME) & MASK;
  }
  return h.toString(16).padStart(16, "0");
}
