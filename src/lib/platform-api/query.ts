/** GET parameters → the arguments of a `list`. Pure, so it can be tested. */

const RESERVED = new Set(["columns", "order", "limit", "offset"]);
const OPS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "contains", "in", "is_null"]);

export type ListArgs = {
  columns?: string[];
  filters: { column: string; op: string; value: string | string[] }[];
  order?: string;
  descending?: boolean;
  limit?: number;
  offset?: number;
};

/**
 *   ?status=active                      equals
 *   ?due_on.lt=2027-01-01               neq gt gte lt lte contains is_null
 *   ?state.in=todo,doing                any of
 *   ?columns=id,name&order=-created_at&limit=50&offset=100
 */
export function parseList(params: URLSearchParams): ListArgs | { error: string } {
  const out: ListArgs = { filters: [] };
  for (const [name, value] of params) {
    if (RESERVED.has(name)) continue;
    const dot = name.lastIndexOf(".");
    const column = dot === -1 ? name : name.slice(0, dot);
    const op = dot === -1 ? "eq" : name.slice(dot + 1);
    if (!column || !OPS.has(op)) return { error: `Unknown filter “${name}”. Use column=value or column.op=value with ${[...OPS].join(", ")}.` };
    out.filters.push({ column, op, value: op === "in" ? value.split(",") : value });
  }
  const columns = params.get("columns");
  if (columns) out.columns = columns.split(",").map((c) => c.trim()).filter(Boolean);
  const order = params.get("order");
  if (order) {
    out.descending = order.startsWith("-");
    out.order = order.replace(/^-/, "");
  }
  for (const key of ["limit", "offset"] as const) {
    const raw = params.get(key);
    if (raw === null) continue;
    if (!/^\d{1,9}$/.test(raw)) return { error: `${key} must be a whole number.` };
    out[key] = Number(raw);
  }
  return out;
}
