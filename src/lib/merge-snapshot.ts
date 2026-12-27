/**
 * Row id → when it left the list by a realtime event: null for a delete, or the
 * row's version when an update took it out of scope (it may come back later).
 */
export type GoneRows = ReadonlyMap<string, string | null>;

/**
 * Fold a server snapshot into a list that realtime and optimistic edits also
 * write to.
 *
 * A refresh reads the table first and lands later, and an event that arrives in
 * between is never sent again. So per row the newer version wins, and a tie
 * keeps the local copy: it is the same row, or one holding an edit still on its
 * way to the server. A local row the snapshot lacks stays only if it can be too
 * new for the snapshot: not in the previous one, and newer than every row here.
 */
export function mergeSnapshot<T extends { id: string }>({
  local,
  previous,
  snapshot,
  version,
  gone,
}: {
  local: readonly T[];
  previous: readonly T[];
  snapshot: readonly T[];
  /** The row's timestamp: updated_at, or created_at for rows never edited. */
  version: (row: T) => string;
  gone?: GoneRows;
}): T[] {
  const at = (row: T) => Date.parse(version(row));
  const held = new Map(local.map((row) => [row.id, row]));
  const known = new Set(previous.map((row) => row.id));
  const out: T[] = [];
  let newest = -Infinity;

  for (const row of snapshot) {
    known.add(row.id);
    newest = Math.max(newest, at(row));
    const left = gone?.get(row.id);
    if (left === null || (left !== undefined && at(row) <= Date.parse(left))) continue;
    const mine = held.get(row.id);
    out.push(mine && at(mine) >= at(row) ? mine : row);
  }
  for (const row of local) {
    if (!known.has(row.id) && at(row) > newest) out.push(row);
  }
  return out;
}
