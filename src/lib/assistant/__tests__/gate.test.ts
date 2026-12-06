import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGate, GATE_HEADER } from "../../../../scripts/assistant-tunnel/gate";

const KEY = "k".repeat(40);
let brain: http.Server;
let gate: http.Server;
let gateUrl = "";
const seen: { url: string; headers: http.IncomingHttpHeaders }[] = [];

const listen = (server: http.Server) =>
  new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));

beforeAll(async () => {
  // A fake brain: echoes what it got, and streams /v1/chat in two pieces.
  brain = http.createServer((req, res) => {
    seen.push({ url: req.url ?? "", headers: req.headers });
    if (req.url === "/v1/chat") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("data: one\n\n");
      setTimeout(() => res.end("data: two\n\n"), 20);
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, url: req.url }));
  });
  const brainPort = await listen(brain);
  gate = createGate({ key: KEY, target: new URL(`http://127.0.0.1:${brainPort}`) });
  gateUrl = `http://127.0.0.1:${await listen(gate)}`;
});

afterAll(() => {
  gate.close();
  brain.close();
});

const withKey = { [GATE_HEADER]: KEY };

describe("assistant gate", () => {
  it("gate: refuses a request without the key before it reaches the brain", async () => {
    const before = seen.length;
    expect((await fetch(`${gateUrl}/health`)).status).toBe(403);
    expect((await fetch(`${gateUrl}/v1/status`, { headers: { [GATE_HEADER]: "wrong" } })).status).toBe(403);
    expect(seen.length).toBe(before);
  });

  it("gate: with the key, /health reaches the brain", async () => {
    const res = await fetch(`${gateUrl}/health`, { headers: withKey });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, url: "/health" });
  });

  it("gate: never passes the key on to the brain", async () => {
    await fetch(`${gateUrl}/v1/status`, { headers: { ...withKey, authorization: "Bearer user-token" } });
    const last = seen[seen.length - 1];
    expect(last.headers[GATE_HEADER]).toBeUndefined();
    expect(last.headers.authorization).toBe("Bearer user-token");
  });

  it("gate: paths other than /health and /v1/ are 404 and never reach the brain", async () => {
    const before = seen.length;
    for (const path of ["/", "/mcp", "/healthz", "/v1", "/v1/../admin", "/v1/%2e%2e/admin"]) {
      expect((await fetch(`${gateUrl}${path}`, { headers: withKey })).status, path).toBe(404);
    }
    expect(seen.length).toBe(before);
  });

  it("gate: streams the brain's chat events as they come", async () => {
    const res = await fetch(`${gateUrl}/v1/chat`, { headers: withKey });
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const reader = res.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toBe("data: one\n\n");
    let rest = "";
    for (let r = await reader.read(); !r.done; r = await reader.read()) rest += new TextDecoder().decode(r.value);
    expect(rest).toBe("data: two\n\n");
  });

  it("gate: refuses to start with a short key", () => {
    expect(() => createGate({ key: "short", target: new URL("http://127.0.0.1:1") })).toThrow();
  });
});
