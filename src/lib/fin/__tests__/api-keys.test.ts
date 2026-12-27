import { beforeEach, describe, expect, it } from "vitest";
import { _resetTouchThrottle, createApiKey, generateApiKey, looksLikeApiKey, revokeApiKey, sha256Hex, touchLastUsed, verifyApiKey } from "../api-keys";
import { FakeDb } from "./fake-db";

const USER = "11111111-1111-4111-8111-111111111111";

function dbWithKey(plain: string, over: Record<string, unknown> = {}, member = true, kind = "member") {
  const db = new FakeDb();
  db.seed("fin_api_keys", [{ user_id: USER, name: "k", key_prefix: plain.slice(0, 12), key_hash: sha256Hex(plain), scopes: ["finance:read"], revoked_at: null, last_used_at: null, ...over }]);
  if (member) db.seed("fin_members", [{ user_id: USER }]);
  db.seed("profiles", [{ id: USER, kind }]);
  return db;
}

describe("api keys", () => {
  beforeEach(() => _resetTouchThrottle());

  it("generates kagu_ + 43 url-safe chars, unique", () => {
    const a = generateApiKey();
    expect(a).toMatch(/^kagu_[A-Za-z0-9_-]{43}$/);
    expect(generateApiKey()).not.toBe(a);
    expect(looksLikeApiKey(a)).toBe(true);
    expect(looksLikeApiKey(a.replace("kagu_", "kfin_"))).toBe(true);
    expect(looksLikeApiKey("kagu_short")).toBe(false);
    expect(looksLikeApiKey(undefined)).toBe(false);
  });

  it("sha256Hex is the known SHA-256 hex", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("verifies a good key and returns owner and scopes", async () => {
    const k = generateApiKey();
    const v = await verifyApiKey(dbWithKey(k).asClient(), k);
    expect(v).toMatchObject({ userId: USER, scopes: ["finance:read"] });
  });

  it("rejects a finance member who was turned into a client", async () => {
    const k = generateApiKey();
    expect(await verifyApiKey(dbWithKey(k, {}, true, "client").asClient(), k)).toBeNull();
  });

  it("rejects unknown, revoked, malformed and non-member keys", async () => {
    const k = generateApiKey();
    expect(await verifyApiKey(dbWithKey(k).asClient(), generateApiKey())).toBeNull();
    expect(await verifyApiKey(dbWithKey(k, { revoked_at: "2026-01-01T00:00:00Z" }).asClient(), k)).toBeNull();
    expect(await verifyApiKey(dbWithKey(k).asClient(), "garbage")).toBeNull();
    expect(await verifyApiKey(dbWithKey(k, {}, false).asClient(), k)).toBeNull();
  });

  it("keeps platform scopes only while the owner is an admin", async () => {
    const k = generateApiKey();
    const scopes = ["finance:read", "platform:read", "platform:write"];
    const owner = (is_admin: boolean, member: boolean) => {
      const db = new FakeDb();
      db.seed("fin_api_keys", [{ user_id: USER, name: "k", key_prefix: "x", key_hash: sha256Hex(k), scopes, revoked_at: null, last_used_at: null }]);
      db.seed("profiles", [{ id: USER, kind: "member", is_admin }]);
      if (member) db.seed("fin_members", [{ user_id: USER }]);
      return db.asClient();
    };
    expect((await verifyApiKey(owner(true, true), k))?.scopes).toEqual(scopes);
    expect((await verifyApiKey(owner(true, false), k))?.scopes).toEqual(["platform:read", "platform:write"]);
    expect((await verifyApiKey(owner(false, true), k))?.scopes).toEqual(["finance:read"]);
    expect(await verifyApiKey(owner(false, false), k)).toBeNull();
  });

  it("createApiKey stores only the hash and returns the plain key once", async () => {
    const db = new FakeDb();
    const r = await createApiKey(db.asClient(), USER, " Claude ", ["finance:read", "finance:write"]);
    if ("error" in r) throw new Error(r.error);
    const stored = db.rows("fin_api_keys")[0];
    expect(stored.key_hash).toBe(sha256Hex(r.plain));
    expect(JSON.stringify(stored)).not.toContain(r.plain);
    expect(stored.key_prefix).toBe(r.plain.slice(0, 12));
    expect(JSON.stringify(r.record)).not.toContain("key_hash");
    expect(await createApiKey(db.asClient(), USER, "x", [])).toHaveProperty("error");
  });

  it("revokes without deleting and throttles last_used_at", async () => {
    const k = generateApiKey();
    const db = dbWithKey(k);
    const id = db.rows("fin_api_keys")[0].id as string;
    await touchLastUsed(db.asClient(), id, 1_000);
    await touchLastUsed(db.asClient(), id, 2_000);
    expect(db.writes.filter((w) => w.op === "update")).toHaveLength(1);
    await touchLastUsed(db.asClient(), id, 1_000 + 6 * 60_000);
    expect(db.writes.filter((w) => w.op === "update")).toHaveLength(2);
    expect(await revokeApiKey(db.asClient(), id)).toEqual({ ok: true });
    expect(db.rows("fin_api_keys")).toHaveLength(1);
    expect(db.rows("fin_api_keys")[0].revoked_at).toBeTruthy();
    expect(await verifyApiKey(db.asClient(), k)).toBeNull();
  });
});
