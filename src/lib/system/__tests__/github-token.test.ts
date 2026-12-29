import { createSign, generateKeyPairSync } from "node:crypto";
import { expect, it, vi } from "vitest";
import { isOurWorkflow } from "../github-token";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const NOW = Date.UTC(2027, 0, 4);
const good = {
  iss: "https://token.actions.githubusercontent.com",
  aud: "kaguos",
  repository: "KaguSoftware/KaguOs",
  ref: "refs/heads/main",
  exp: NOW / 1000 + 300,
};
const keys = async () => [{ ...publicKey.export({ format: "jwk" }), kid: "k1" }];
const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(claims: object, header: object = { alg: "RS256", kid: "k1" }, key = privateKey) {
  const body = `${part(header)}.${part(claims)}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(key).toString("base64url")}`;
}

it("accepts our own main branch", async () => {
  expect(await isOurWorkflow(token(good), NOW, keys)).toBe(true);
});

it.each([
  ["another repository", { repository: "someone/KaguOs" }],
  ["another branch", { ref: "refs/heads/feature" }],
  ["a pull request", { ref: "refs/pull/1/merge" }],
  ["a token meant for someone else", { aud: "https://github.com/KaguSoftware" }],
  ["another issuer", { iss: "https://example.com" }],
  ["an expired token", { exp: NOW / 1000 - 1 }],
  ["a token that never expires", { exp: undefined }],
])("refuses %s without asking GitHub for its keys", async (_what, change) => {
  const spy = vi.fn(keys);
  expect(await isOurWorkflow(token({ ...good, ...change }), NOW, spy)).toBe(false);
  expect(spy).not.toHaveBeenCalled();
});

it("refuses a forged signature, a changed body, an unknown key and an unsigned token", async () => {
  const forger = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  expect(await isOurWorkflow(token(good, undefined, forger), NOW, keys)).toBe(false);
  const [h, , s] = token(good).split(".");
  expect(await isOurWorkflow(`${h}.${part({ ...good, actor: "x" })}.${s}`, NOW, keys)).toBe(false);
  expect(await isOurWorkflow(token(good, { alg: "RS256", kid: "other" }), NOW, keys)).toBe(false);
  expect(await isOurWorkflow(`${part({ alg: "none" })}.${part(good)}.`, NOW, keys)).toBe(false);
  for (const junk of ["", "a.b", "a.b.c"]) expect(await isOurWorkflow(junk, NOW, keys)).toBe(false);
});
