import { isoAddDays, isWeekend } from "../fx";
import { parseTcmbXml, tcmbUrl, type TcmbBulletin } from "../tcmb";
import type { FinFxRate } from "../types";
import { type FinDb } from "./common";
import { todayInIstanbul } from "@/lib/dates";

export type RateResolution = {
  rate: string;
  rateDate: string;
  source: "identity" | "tcmb" | "tcmb_stale";
};

const LOOKBACK_DAYS = 10;
const FETCH_TIMEOUT_MS = 8000;

/**
 * Fetch one TCMB bulletin. null = none published that day (weekend/holiday/404)
 * or TCMB unreachable; `unreachable()` tells the two apart for the stale flag.
 */
let lastFetchUnreachable = false;
export async function fetchTcmbBulletin(date?: string): Promise<TcmbBulletin | null> {
  lastFetchUnreachable = false;
  try {
    const res = await fetch(tcmbUrl(date), {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: "application/xml,text/xml" },
      cache: "no-store",
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      lastFetchUnreachable = true;
      return null;
    }
    return parseTcmbXml(await res.text());
  } catch {
    lastFetchUnreachable = true;
    return null;
  }
}

/** Upsert one bulletin into fin_fx_rates. Idempotent on (rate_date, currency). Returns rows written. */
export async function storeBulletin(db: FinDb, bulletin: TcmbBulletin): Promise<number> {
  const rows = bulletin.rates
    .filter((r) => r.forexBuying !== null || r.forexSelling !== null)
    .map((r) => ({
      rate_date: bulletin.bulletinDate,
      currency: r.currency,
      forex_buying: r.forexBuying,
      forex_selling: r.forexSelling,
      source: "tcmb",
    }));
  if (rows.length === 0) return 0;
  const { error } = await db.from("fin_fx_rates").upsert(rows, { onConflict: "rate_date,currency" });
  if (error) throw new Error(`fin_fx_rates upsert failed: ${error.message}`);
  return rows.length;
}

/**
 * Rate for `currency` on `date` (TRY per 1 unit, ForexBuying).
 *
 * Order: TRY identity -> cache (fin_fx_rates) -> TCMB archive for that date and
 * up to ~10 previous days until a bulletin is found (weekends skipped) -> the
 * latest cached rate of any age, flagged `tcmb_stale` -> null.
 *
 * `persist: false` (preview) may still hit the network but never INSERTS into
 * the cache, so a preview writes nothing.
 */
export async function getOrFetchRate(
  db: FinDb,
  date: string,
  currency: string,
  opts: { persist?: boolean; today?: string } = {}
): Promise<RateResolution | null> {
  const persist = opts.persist ?? true;
  const code = currency.toUpperCase();
  if (code === "TRY") return { rate: "1", rateDate: date, source: "identity" };

  const today = opts.today ?? todayInIstanbul();
  const from = isoAddDays(date, -LOOKBACK_DAYS);
  const { data: cachedRows } = await db
    .from("fin_fx_rates")
    .select("*")
    .eq("currency", code)
    .gte("rate_date", from)
    .lte("rate_date", date);
  const cached = (cachedRows ?? []) as FinFxRate[];
  const byDate = new Map(cached.map((r) => [r.rate_date, r]));

  let unreachable = false;
  for (let i = 0; i <= LOOKBACK_DAYS; i++) {
    const d = isoAddDays(date, -i);
    const hit = byDate.get(d);
    if (hit?.forex_buying) {
      // A fetch failed for a newer business day: this may be older than the real bulletin.
      return { rate: String(hit.forex_buying), rateDate: d, source: unreachable ? "tcmb_stale" : "tcmb" };
    }
    // Once TCMB fails, only the cache is tried: each hanging fetch costs FETCH_TIMEOUT_MS.
    if (unreachable || isWeekend(d) || d > today) continue;
    const bulletin = await fetchTcmbBulletin(d);
    if (!bulletin) {
      if (lastFetchUnreachable) unreachable = true;
      continue;
    }
    if (persist) {
      try {
        await storeBulletin(db, bulletin);
      } catch {
        /* cache write failure must not break the lookup */
      }
    }
    const found = bulletin.rates.find((r) => r.currency === code && r.forexBuying);
    if (found?.forexBuying) {
      return { rate: found.forexBuying, rateDate: bulletin.bulletinDate, source: "tcmb" };
    }
  }

  // Stale fallback: newest cached row at or before `date`, else the newest at all.
  const { data: latest } = await db
    .from("fin_fx_rates")
    .select("*")
    .eq("currency", code)
    .order("rate_date", { ascending: false })
    .limit(1);
  const row = ((latest ?? []) as FinFxRate[])[0];
  if (row?.forex_buying) {
    return { rate: String(row.forex_buying), rateDate: row.rate_date, source: "tcmb_stale" };
  }
  return null;
}

/**
 * Cron entry: fetch the bulletin for `date` and store it. No bulletin that day
 * is normal on a holiday (bulletinDate null), until there has been none for
 * longer than any holiday lasts.
 */
export async function fetchAndStoreTcmb(
  db: FinDb,
  date: string
): Promise<{ ok: true; bulletinDate: string | null; stored: number } | { ok: false; error: string }> {
  const bulletin = await fetchTcmbBulletin(date);
  if (!bulletin) {
    if (lastFetchUnreachable) return { ok: false, error: "TCMB could not be reached." };
    const { data, error } = await db
      .from("fin_fx_rates")
      .select("rate_date")
      .gte("rate_date", isoAddDays(date, -LOOKBACK_DAYS))
      .limit(1);
    if (error) return { ok: false, error: `fin_fx_rates: ${error.message}` };
    if (!data?.length) return { ok: false, error: `No TCMB bulletin stored in the last ${LOOKBACK_DAYS} days.` };
    return { ok: true, bulletinDate: null, stored: 0 };
  }
  try {
    const stored = await storeBulletin(db, bulletin);
    return { ok: true, bulletinDate: bulletin.bulletinDate, stored };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "store failed" };
  }
}
