import { formatMoney } from "../format";

/**
 * Output shaping for MCP tools. Every result is a one-line human summary plus
 * compact JSON. Amounts stay in MINOR units (kuruş/cents) so nothing is lost,
 * and each `...Minor` / `..._minor` number gets a sibling formatted string
 * (`amount_minor` -> `amount_formatted`) in the row's own currency, while
 * `*TryMinor` / `*_try_minor` are always formatted as TRY.
 */

const DROP = new Set(["created_by", "updated_by", "created_at", "updated_at", "key_hash", "legacy_transaction_id", "legacy_recurring_item_id"]);

function stem(key: string): { base: string; isTry: boolean; sep: "_" | "camel" } | null {
  let m = /^(.*)_try_minor$/.exec(key);
  if (m) return { base: `${m[1]}_try`, isTry: true, sep: "_" };
  m = /^(.*)_minor$/.exec(key);
  if (m) return { base: m[1], isTry: false, sep: "_" };
  m = /^(.*)TryMinor$/.exec(key);
  if (m) return { base: `${m[1]}Try`, isTry: true, sep: "camel" };
  m = /^(.*)Minor$/.exec(key);
  if (m) return { base: m[1], isTry: false, sep: "camel" };
  return null;
}

export function humanize(value: unknown, currencyCtx = "TRY"): unknown {
  if (Array.isArray(value)) return value.map((v) => humanize(v, currencyCtx));
  if (value === null || typeof value !== "object") return value;
  const obj = value as Record<string, unknown>;
  const cur = typeof obj.currency === "string" && /^[A-Z]{3}$/.test(obj.currency) ? obj.currency : currencyCtx;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (DROP.has(k) || v === undefined) continue;
    out[k] = humanize(v, cur);
    const s = stem(k);
    if (!s) continue;
    const c = s.isTry ? "TRY" : cur;
    const fmtKey = s.sep === "_" ? `${s.base}_formatted` : `${s.base}Formatted`;
    if (typeof v === "number" && Number.isSafeInteger(v)) out[fmtKey] = formatMoney(v, c);
    else if (v && typeof v === "object" && !Array.isArray(v)) {
      // a { best, expected, worst } scenario triple (TRY)
      const f: Record<string, string> = {};
      for (const [sk, sv] of Object.entries(v as Record<string, unknown>)) {
        if (typeof sv === "number" && Number.isSafeInteger(sv)) f[sk] = formatMoney(sv, c);
      }
      if (Object.keys(f).length) out[fmtKey] = f;
    }
  }
  return out;
}

export type ToolOut = { summary: string; data?: unknown; isError?: boolean };

export function toResult(out: ToolOut) {
  const text = out.data === undefined ? out.summary : `${out.summary}\n${JSON.stringify(humanize(out.data))}`;
  return { content: [{ type: "text" as const, text }], ...(out.isError ? { isError: true } : {}) };
}

export const errorOut = (message: string): ToolOut => ({ summary: message, isError: true });
