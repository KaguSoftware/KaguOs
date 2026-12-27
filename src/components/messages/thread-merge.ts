import { REMOVED_BODY } from "@/components/messages/moderation";
import type { Message } from "@/lib/types";

/** How a thread folds server rows into the list it already holds. Pure. */

export function isTemp(m: { id: string }) {
  return m.id.startsWith("temp-");
}

/** Clock slack when asking "could this row be that temp, delivered?". */
const SKEW_MS = 60_000;

/** Could this row be that temp, delivered? Never on an empty body: two
 *  photo-only lines are not the same photo. */
export function isDelivered(temp: Message, row: Message) {
  return (
    row.sender_id === temp.sender_id &&
    !isTemp(row) &&
    row.body !== "" &&
    row.body === temp.body &&
    Date.parse(row.created_at) >= Date.parse(temp.created_at) - SKEW_MS
  );
}

/** The real row in a temp's place, keeping the cards and images the temp had
 *  already hydrated wherever the row arrives without them. */
export function settleTemp(temp: Message, row: Message): Message {
  return {
    ...row,
    images: row.images ?? temp.images,
    reply_to: row.reply_to ?? temp.reply_to,
    task: row.task ?? temp.task,
  };
}

/**
 * The optimistic line a row of mine confirms. One still in flight wins over a
 * failed one; a failed one can match too, because "failed" sometimes only means
 * the answer got lost. But never on an empty body: two photo-only lines are not
 * the same photo. Two of those in flight are not told apart either: guessing
 * wrong would hide the one that fails, and each send settles its own line.
 */
export function findTemp(
  rows: Message[],
  row: Message,
  isFailed: (id: string) => boolean
): Message | undefined {
  const same = rows.filter((m) => isTemp(m) && m.body === row.body);
  const flying = same.filter((m) => !isFailed(m.id));
  if (!row.body) return flying.length === 1 ? flying[0] : undefined;
  return flying[0] ?? same[0];
}

/**
 * An admin removal rewrites the row, but every reply holds its own copy of the
 * quoted words. `alsoRemoved` covers an original that isn't in the list.
 */
export function withRemovedQuotes(
  rows: Message[],
  alsoRemoved?: string
): Message[] {
  const removed = new Set(
    rows.filter((m) => m.body === REMOVED_BODY).map((m) => m.id)
  );
  if (alsoRemoved) removed.add(alsoRemoved);
  if (removed.size === 0) return rows;
  return rows.map((m) =>
    m.reply_to &&
    removed.has(m.reply_to.id) &&
    (m.reply_to.body !== REMOVED_BODY || m.reply_to.has_image)
      ? {
          ...m,
          reply_to: { ...m.reply_to, body: REMOVED_BODY, has_image: false },
        }
      : m
  );
}

/**
 * Fold a freshly fetched run of rows into the held list.
 *
 * A merge, not a replacement: older pages the reader loaded and lines still
 * being sent must both survive. The fresh row wins (it carries read_at flips)
 * but keeps locally held images and cards if it has none. `gap` means the page
 * doesn't reach back to the held rows, so everything older than it is let go:
 * paging back from the page is honest, a silent hole in the middle is not.
 */
export function mergePage(
  held: Message[],
  page: Message[],
  meId: string,
  gap = false
): Message[] {
  const fresh = new Map(page.map((m) => [m.id, m]));
  const heldIds = new Set(held.map((m) => m.id));
  const floor = gap && page[0] ? Date.parse(page[0].created_at) : -Infinity;
  const merged = held
    .filter(
      (m) =>
        isTemp(m) || fresh.has(m.id) || Date.parse(m.created_at) >= floor
    )
    .map((m) => {
      const next = fresh.get(m.id);
      if (!next) return m;
      return next.body === REMOVED_BODY
        ? { ...next, images: [], task: null }
        : settleTemp(m, next);
    });
  for (const row of page) {
    if (heldIds.has(row.id)) continue;
    const at =
      row.sender_id === meId
        ? merged.findIndex((m) => isTemp(m) && isDelivered(m, row))
        : -1;
    if (at === -1) merged.push(row);
    else merged[at] = settleTemp(merged[at]!, row);
  }
  return withRemovedQuotes(
    merged.sort((a, b) => a.created_at.localeCompare(b.created_at))
  );
}
