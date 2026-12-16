import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;
type Err = { message: string; code?: string } | null;

/** Unique constraints the real schema has; the fake enforces them like Postgres would. */
const UNIQUE: Record<string, string[][]> = {
  fin_invoices: [["internal_number"]],
  fin_transactions: [["recurring_rule_id", "recurring_due_on"], ["reverses_id"]],
  fin_fx_rates: [["rate_date", "currency"]],
  fin_api_keys: [["key_hash"]],
};

export class FakeDb {
  tables = new Map<string, Row[]>();
  /** Every insert/update/upsert, for "preview writes nothing" assertions. */
  writes: { table: string; op: string; row: Row }[] = [];

  seed(table: string, rows: Row[]) {
    const t = this.tables.get(table) ?? [];
    for (const r of rows) t.push({ id: randomUUID(), created_at: new Date().toISOString(), ...r });
    this.tables.set(table, t);
    return this;
  }
  rows(table: string): Row[] {
    return this.tables.get(table) ?? [];
  }
  from(table: string) {
    return new Query(this, table);
  }
  asClient(): SupabaseClient {
    return this as unknown as SupabaseClient;
  }
}

type Filter = (r: Row) => boolean;

const likeRe = (pattern: string, ci: boolean) =>
  new RegExp(
    "^" +
      pattern
        .replace(/\\([\\%_])/g, "\u0000$1")
        .replace(/[.*+?^${}()|[\]]/g, "\\$&")
        .replace(/%/g, ".*")
        .replace(/_/g, ".")
        .replace(/\u0000(.)/g, (_m, c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) +
      "$",
    ci ? "i" : ""
  );

class Query implements PromiseLike<{ data: unknown; error: Err; count?: number | null }> {
  private op: "select" | "insert" | "update" | "upsert" = "select";
  private filters: Filter[] = [];
  private payload: Row | Row[] | null = null;
  private onConflict: string | undefined;
  private wantCount = false;
  private returning = false;
  private orders: { col: string; asc: boolean }[] = [];
  private lo = 0;
  private hi = Infinity;
  private cols: string[] | null = null;
  private mode: "many" | "single" | "maybe" = "many";

  constructor(
    private db: FakeDb,
    private table: string
  ) {}

  select(cols?: string, opts?: { count?: string }) {
    if (cols && cols !== "*") this.cols = cols.split(",").map((c) => c.trim());
    if (this.op === "select") this.op = "select";
    else this.returning = true;
    if (opts?.count) this.wantCount = true;
    return this;
  }
  insert(p: Row | Row[]) {
    this.op = "insert";
    this.payload = p;
    return this;
  }
  update(p: Row) {
    this.op = "update";
    this.payload = p;
    return this;
  }
  upsert(p: Row | Row[], o?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = p;
    this.onConflict = o?.onConflict;
    return this;
  }
  private f(fn: Filter) {
    this.filters.push(fn);
    return this;
  }
  eq(c: string, v: unknown) {
    return this.f((r) => r[c] === v);
  }
  neq(c: string, v: unknown) {
    return this.f((r) => r[c] !== v);
  }
  in(c: string, vs: unknown[]) {
    return this.f((r) => vs.includes(r[c]));
  }
  is(c: string, v: unknown) {
    return this.f((r) => (v === null ? r[c] == null : r[c] === v));
  }
  gt(c: string, v: unknown) {
    return this.f((r) => (r[c] as string | number) > (v as string | number));
  }
  gte(c: string, v: unknown) {
    return this.f((r) => (r[c] as string | number) >= (v as string | number));
  }
  lte(c: string, v: unknown) {
    return this.f((r) => (r[c] as string | number) <= (v as string | number));
  }
  like(c: string, p: string) {
    const re = likeRe(p, false);
    return this.f((r) => typeof r[c] === "string" && re.test(r[c] as string));
  }
  ilike(c: string, p: string) {
    const re = likeRe(p, true);
    return this.f((r) => typeof r[c] === "string" && re.test(r[c] as string));
  }
  order(col: string, o?: { ascending?: boolean }) {
    this.orders.push({ col, asc: o?.ascending !== false });
    return this;
  }
  range(a: number, b: number) {
    this.lo = a;
    this.hi = b;
    return this;
  }
  limit(n: number) {
    this.lo = 0;
    this.hi = n - 1;
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybe";
    return this;
  }

  private violates(table: Row[], row: Row, ignore?: Row): boolean {
    for (const cols of UNIQUE[this.table] ?? []) {
      if (cols.some((c) => row[c] == null)) continue;
      if (table.some((o) => o !== ignore && cols.every((c) => o[c] === row[c]))) return true;
    }
    return false;
  }

  private run(): { data: unknown; error: Err; count?: number | null } {
    const table = this.db.tables.get(this.table) ?? [];
    this.db.tables.set(this.table, table);
    const matching = () => table.filter((r) => this.filters.every((f) => f(r)));
    let out: Row[] = [];

    if (this.op === "insert") {
      const rows = (Array.isArray(this.payload) ? this.payload : [this.payload!]) as Row[];
      for (const r of rows) {
        const row: Row = { id: randomUUID(), created_at: new Date().toISOString(), status: undefined, ...r };
        if (row.status === undefined) delete row.status;
        if (this.violates(table, row)) return { data: null, error: { message: `duplicate key on ${this.table}`, code: "23505" } };
        table.push(row);
        this.db.writes.push({ table: this.table, op: "insert", row });
        out.push(row);
      }
    } else if (this.op === "update") {
      for (const r of matching()) {
        Object.assign(r, this.payload as Row);
        this.db.writes.push({ table: this.table, op: "update", row: { ...r } });
        out.push(r);
      }
    } else if (this.op === "upsert") {
      const keys = (this.onConflict ?? "id").split(",");
      for (const r of (Array.isArray(this.payload) ? this.payload : [this.payload!]) as Row[]) {
        const ex = table.find((o) => keys.every((k) => o[k] === r[k]));
        if (ex) Object.assign(ex, r);
        else table.push({ id: randomUUID(), ...r });
        this.db.writes.push({ table: this.table, op: "upsert", row: r });
      }
    } else {
      out = matching();
    }

    const count = this.wantCount ? out.length : null;
    if (this.op === "select") {
      for (const o of [...this.orders].reverse()) {
        out = [...out].sort((a, b) => {
          const x = a[o.col] as string | number,
            y = b[o.col] as string | number;
          return (x < y ? -1 : x > y ? 1 : 0) * (o.asc ? 1 : -1);
        });
      }
      out = out.slice(this.lo, this.hi === Infinity ? undefined : this.hi + 1);
    }
    const returnsRows = this.op === "select" || this.returning;
    if (!returnsRows) return { data: null, error: null, count };
    const copy = out.map((r) => {
      if (!this.cols) return { ...r };
      return Object.fromEntries(this.cols.map((c) => [c, r[c]]));
    });
    if (this.mode === "single") {
      return copy.length === 1 ? { data: copy[0], error: null } : { data: null, error: { message: "single row expected" } };
    }
    if (this.mode === "maybe") return { data: copy[0] ?? null, error: copy.length > 1 ? { message: "multiple rows" } : null };
    return { data: copy, error: null, count };
  }

  then<R1 = { data: unknown; error: Err; count?: number | null }, R2 = never>(
    ok?: ((v: { data: unknown; error: Err; count?: number | null }) => R1 | PromiseLike<R1>) | null,
    bad?: ((e: unknown) => R2 | PromiseLike<R2>) | null
  ): PromiseLike<R1 | R2> {
    return Promise.resolve().then(() => this.run()).then(ok, bad);
  }
}
