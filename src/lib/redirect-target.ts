/**
 * Where a server action's redirect() is sending the user, or null when `error`
 * isn't a redirect. Next rejects the client's action promise with this error
 * WHILE it navigates, so a caller that catches it must not read it as failure.
 * Digest format: `NEXT_REDIRECT;push;/comms;307;` (the URL may itself hold a ";").
 */
export function redirectTarget(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("digest" in error)) return null;
  const { digest } = error;
  if (typeof digest !== "string") return null;
  const parts = digest.split(";");
  if (parts[0] !== "NEXT_REDIRECT" || parts.length < 5) return null;
  return parts.slice(2, -2).join(";");
}

/** The places lib/data/session.ts's guards send someone who may not do this. */
const GUARD_TARGETS = new Set(["/login", "/signed-out", "/", "/portal"]);

/** True when the redirect means "you were turned away", not "done, go here". */
export function isGuardRedirect(target: string): boolean {
  return GUARD_TARGETS.has(target.split(/[?#]/)[0]);
}
