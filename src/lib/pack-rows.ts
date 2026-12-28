/**
 * Long lists, sent to the browser by column.
 *
 * A list handed to a client component repeats every column name on every row,
 * and most columns repeat a few values (project, author, status, null). On
 * boards that send thousands of rows that was most of the page. Pack on the
 * server, unpack in the client component: the rows come back identical.
 */

type Column =
  /** Every row holds this value. */
  | { all: unknown }
  /** Few distinct values: the values once, then an index per row. */
  | { of: unknown[]; at: number[] }
  | { each: unknown[] };

export type PackedRows<T> = {
  length: number;
  columns: { [K in keyof T]?: Column };
};

const isPlain = (value: unknown) => value === null || typeof value !== "object";

/** Every row must have the same keys, as rows of one select do. */
export function packRows<T extends object>(rows: readonly T[]): PackedRows<T> {
  const columns: PackedRows<T>["columns"] = {};
  for (const key of Object.keys(rows[0] ?? {}) as (keyof T)[]) {
    const each = rows.map((row) => row[key] as unknown);
    const index = new Map<unknown, number>();
    // Objects are compared by identity, so repeats of them can't be found.
    if (each.every(isPlain)) for (const v of each) if (!index.has(v)) index.set(v, index.size);

    if (index.size === 1) columns[key] = { all: each[0] };
    else if (index.size > 0 && index.size <= rows.length / 2) {
      columns[key] = { of: [...index.keys()], at: each.map((v) => index.get(v)!) };
    } else columns[key] = { each };
  }
  return { length: rows.length, columns };
}

export function unpackRows<T extends object>(packed: PackedRows<T>): T[] {
  const rows: Record<string, unknown>[] = Array.from({ length: packed.length }, () => ({}));
  for (const [key, column] of Object.entries(packed.columns) as [string, Column][]) {
    if ("all" in column) for (const row of rows) row[key] = column.all;
    else if ("each" in column) rows.forEach((row, i) => (row[key] = column.each[i]));
    else rows.forEach((row, i) => (row[key] = column.of[column.at[i]]));
  }
  return rows as T[];
}
