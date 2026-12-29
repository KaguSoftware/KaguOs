import "server-only";
import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

/**
 * Checks the signed token GitHub gives a workflow run, so our own workflows can
 * report to KaguOS without a shared secret to set up or leak.
 * https://docs.github.com/en/actions/reference/security/oidc
 */
const ISSUER = "https://token.actions.githubusercontent.com";
const REPOSITORY = "kagusoftware/kaguos";
export const AUDIENCE = "kaguos";

type Key = JsonWebKey & { kid?: string };

async function githubKeys(): Promise<Key[]> {
  const res = await fetch(`${ISSUER}/.well-known/jwks`, { signal: AbortSignal.timeout(5000), cache: "no-store" });
  if (!res.ok) throw new Error(`GitHub keys: HTTP ${res.status}`);
  return ((await res.json()) as { keys: Key[] }).keys;
}

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;

/** True only for a run of this repository's main branch. */
export async function isOurWorkflow(token: string, now = Date.now(), keys = githubKeys): Promise<boolean> {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  let header, claims;
  try {
    header = decode(parts[0]);
    claims = decode(parts[1]);
  } catch {
    return false;
  }
  // The cheap refusals first, so a stranger can't make us call GitHub.
  if (header?.alg !== "RS256" || claims?.iss !== ISSUER || claims.aud !== AUDIENCE) return false;
  if (String(claims.repository).toLowerCase() !== REPOSITORY || claims.ref !== "refs/heads/main") return false;
  const seconds = now / 1000;
  if (typeof claims.exp !== "number" || claims.exp < seconds) return false;
  if (typeof claims.nbf === "number" && claims.nbf > seconds + 60) return false;

  const key = (await keys()).find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!key) return false;
  return verify(
    "RSA-SHA256",
    Buffer.from(`${parts[0]}.${parts[1]}`),
    createPublicKey({ key, format: "jwk" }),
    Buffer.from(parts[2], "base64url")
  );
}
