/**
 * Move one row a place up or down in a list ordered by `sort`, and return only
 * the rows whose `sort` has to change.
 *
 * With distinct values that is a plain swap of two. Rows that share a value
 * (seeded plans do) are spread upwards just enough to be distinct, so a tie can
 * never jump past the rest of its list. `rows` must already be in display order.
 */
export function moveInOrder(
  rows: { id: string; sort: number }[],
  id: string,
  direction: "up" | "down"
): { id: string; sort: number }[] {
  const from = rows.findIndex((row) => row.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= rows.length) return [];

  const order = [...rows];
  [order[from], order[to]] = [order[to], order[from]];

  let previous = -Infinity;
  return order.flatMap((row, position) => {
    const sort = Math.max(rows[position].sort, previous + 1);
    previous = sort;
    return sort === row.sort ? [] : [{ id: row.id, sort }];
  });
}
