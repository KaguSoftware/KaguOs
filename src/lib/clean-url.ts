/**
 * What someone typed or pasted, as a link that opens: a bare `kagu.co` gets
 * https in front, blank is null. It doesn't vet the scheme beyond that: a link a
 * CLIENT will see goes through `urlOf` in actions/portal-write instead.
 */
export function cleanUrl(value: unknown): string | null {
  const url = String(value ?? "").trim();
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}
