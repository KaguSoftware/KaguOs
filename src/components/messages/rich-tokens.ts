/**
 * What inside a message body is a link or an `@mention`. Pure, and shared by
 * the bubble (rich-text.tsx) and the composer, so a name that LOOKS mentioned
 * is exactly a name that gets notified.
 */

/**
 * The app's own top-level segments, so a pasted deep link into the product
 * becomes a real client-side navigation rather than a page load.
 */
const SECTIONS =
  "debug|testing|work|learn|management|marketing|messages|comms|admin|account|finance|urgent|assistant|video";

/**
 * An absolute web URL (or a bare `www.`), or an internal path into a known
 * section: `/work`, `/work/x`, `/work.`, but not `/workshop` or `/work.html`.
 */
const LINK = new RegExp(
  `(?:https?://|www\\.)\\S+|/(?:${SECTIONS})(?:[/?#]\\S*)?(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}])`,
  "giu"
);

// The character before a token is checked by hand rather than with a
// lookbehind: Safari before 16.4 refuses to parse one, which would take the
// whole page down.
const OPENS_PATH = /[\s([{<"'“‘«]/u;
/** Before an @: a letter, digit, dot or slash means an email address or a URL. */
const INSIDE_ADDRESS = /[\p{L}\p{M}\p{N}_.@/+-]/u;

export type RichToken = {
  type: "text" | "link" | "mention";
  text: string;
  /** Links only. */
  href?: string;
  internal?: boolean;
};

export function firstName(name: string) {
  return name.split(" ")[0]!;
}

/** Matches `@Name` for any of `names`; null when there is nobody to name. */
export function mentionPattern(names: Iterable<string>): RegExp | null {
  const alternatives = [...new Set(names)]
    .filter(Boolean)
    // Longest first, or "Ali" would win inside "Ali-Reza".
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"));
  if (alternatives.length === 0) return null;
  // \b only knows ASCII letters, so it never ended a name like "Işı" or "علی".
  return new RegExp(
    `@(?:${alternatives.join("|")})(?![\\p{L}\\p{M}\\p{N}_])`,
    "giu"
  );
}

function mentionsIn(text: string, pattern: RegExp) {
  return [...text.matchAll(pattern)].filter(
    (m) => m.index === 0 || !INSIDE_ADDRESS.test(text[m.index - 1]!)
  );
}

/** Trailing punctuation belongs to the sentence, not to the link. */
function trimLink(raw: string) {
  let link = raw;
  while (/[.,;:!?)\]}'"]$/.test(link)) {
    // …except a bracket the link itself opened: /wiki/Mercury_(planet)
    if (
      link.endsWith(")") &&
      link.split("(").length >= link.split(")").length
    )
      break;
    link = link.slice(0, -1);
  }
  return link;
}

/** One line of a message, split into text, links and mentions. */
export function tokenize(line: string, mentions: RegExp | null): RichToken[] {
  const found: { at: number; token: RichToken }[] = [];
  for (const m of line.matchAll(LINK)) {
    const internal = m[0].startsWith("/");
    if (internal && m.index > 0 && !OPENS_PATH.test(line[m.index - 1]!)) continue;
    const text = trimLink(m[0]);
    found.push({
      at: m.index,
      token: {
        type: "link",
        text,
        internal,
        href: /^www\./i.test(text) ? `https://${text}` : text,
      },
    });
  }
  if (mentions)
    for (const m of mentionsIn(line, mentions))
      found.push({ at: m.index, token: { type: "mention", text: m[0] } });
  found.sort((a, b) => a.at - b.at);

  const tokens: RichToken[] = [];
  let cursor = 0;
  for (const { at, token } of found) {
    // An @name inside a link's own text belongs to the link.
    if (at < cursor) continue;
    if (at > cursor) tokens.push({ type: "text", text: line.slice(cursor, at) });
    tokens.push(token);
    cursor = at + token.text.length;
  }
  if (cursor < line.length)
    tokens.push({ type: "text", text: line.slice(cursor) });
  return tokens;
}

/**
 * Who a finished message names, read from the text itself so a typed name, a
 * restored draft and a picked name all count. `pickedIds` (the @ menu) only
 * settles which of two people with the same first name was meant; with no pick
 * to go on, both are told.
 */
export function mentionedIds(
  text: string,
  people: { id: string; name: string }[],
  pickedIds: string[]
): string[] {
  const pattern = mentionPattern(people.map((p) => firstName(p.name)));
  if (!pattern) return [];
  const named = new Set(
    text
      .split("\n")
      .flatMap((line) => tokenize(line, pattern))
      .filter((t) => t.type === "mention")
      .map((t) => t.text.slice(1).toLowerCase())
  );
  const key = (p: { name: string }) => firstName(p.name).toLowerCase();
  const hits = people.filter((p) => named.has(key(p)));
  const settled = new Set(
    hits.filter((p) => pickedIds.includes(p.id)).map(key)
  );
  return hits
    .filter((p) => !settled.has(key(p)) || pickedIds.includes(p.id))
    .map((p) => p.id);
}
