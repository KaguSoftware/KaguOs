import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGate, GATE_HEADER } from "../../../../scripts/assistant-tunnel/gate";

const KEY = "k".repeat(40);
let brain: http.Server;
let gate: http.Server;
let gateUrl = "";
const upgrades: { url: string; headers: http.IncomingHttpHeaders }[] = [];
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
  // And a fake socket: refuses the ticket "xxx…", else echoes.
  brain.on("upgrade", (req, socket) => {
    upgrades.push({ url: req.url ?? "", headers: req.headers });
    if (req.headers["sec-websocket-protocol"]?.includes("ticket.x")) return void socket.end("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
    socket.on("error", () => {});
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Protocol: assistant.v1\r\n\r\n");
    socket.on("data", (data) => socket.write(`echo ${String(data)}`));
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

  // ── The WebSocket way in: no gate key, so everything else about it is checked ──

  /** Knocks with a raw upgrade request; the status line, or "101" plus an echo through the open socket. */
  const knock = (change: { path?: string; method?: string; headers?: Record<string, string | undefined>; say?: string } = {}) =>
    new Promise<{ status: number; echo?: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
      const headers = {
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-version": "13",
        "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
        "sec-websocket-protocol": `assistant.v1, ticket.${"t".repeat(43)}`,
        origin: "https://kagu-os.vercel.app",
        ...change.headers,
      };
      const req = http.request(`${gateUrl}${change.path ?? "/v1/socket"}`, {
        method: change.method ?? "GET",
        headers: Object.fromEntries(Object.entries(headers).filter(([, v]) => v !== undefined)) as Record<string, string>,
      });
      req.on("error", reject);
      req.on("response", (res) => (res.resume(), resolve({ status: res.statusCode ?? 0, headers: res.headers })));
      req.on("upgrade", (res, socket) => {
        socket.on("data", (data) => {
          resolve({ status: 101, echo: String(data), headers: res.headers });
          socket.destroy();
        });
        socket.write(change.say ?? "hello");
      });
      req.end();
    });

  it("gate: a ticketed socket from a Kagu OS page goes through, both ways", async () => {
    const answer = await knock({ say: "ping" });
    expect(answer).toMatchObject({ status: 101, echo: "echo ping" });
    expect(answer.headers["sec-websocket-protocol"]).toBe("assistant.v1");
  });

  it("gate: a socket passes on no cookie, login or gate key", async () => {
    await knock({ headers: { cookie: "sb=secret", authorization: "Bearer x", [GATE_HEADER]: KEY, "x-forwarded-for": "1.2.3.4" } });
    const last = upgrades[upgrades.length - 1];
    expect(Object.keys(last.headers).sort()).toEqual(["connection", "host", "sec-websocket-key", "sec-websocket-protocol", "sec-websocket-version", "upgrade"]);
  });

  it("gate: a socket without a ticket, from another site, or to another path never reaches the brain", async () => {
    const before = upgrades.length + seen.length;
    const refused: [string, Parameters<typeof knock>[0]][] = [
      ["no ticket", { headers: { "sec-websocket-protocol": undefined } }],
      ["only the protocol name", { headers: { "sec-websocket-protocol": "assistant.v1" } }],
      ["a short ticket", { headers: { "sec-websocket-protocol": "assistant.v1, ticket.abc" } }],
      ["more after the ticket", { headers: { "sec-websocket-protocol": `assistant.v1, ticket.${"t".repeat(43)}, x` } }],
      ["another site", { headers: { origin: "https://evil.example" } }],
      ["a lookalike site", { headers: { origin: "https://kagu-os.vercel.app.evil.example" } }],
      ["no origin", { headers: { origin: undefined } }],
      ["another upgrade", { headers: { upgrade: "h2c" } }],
      ["a POST", { method: "POST" }],
      ["the chat route", { path: "/v1/chat" }],
      ["a path below", { path: "/v1/socket/ticket" }],
      ["a query", { path: "/v1/socket?a=1" }],
      ["the MCP server", { path: "/mcp" }],
      ["a path trick", { path: "/v1/socket/%2e%2e/drafts" }],
      ["even with the gate key", { path: "/v1/drafts", headers: { [GATE_HEADER]: KEY } }],
    ];
    for (const [what, change] of refused) expect((await knock(change)).status, what).toBe(403);
    expect(upgrades.length + seen.length).toBe(before);
  });

  it("gate: asking for a ticket still needs the gate key", async () => {
    expect((await fetch(`${gateUrl}/v1/socket/ticket`, { method: "POST" })).status).toBe(403);
    expect((await fetch(`${gateUrl}/v1/socket`)).status).toBe(403);
  });

  it("gate: a ticket the brain refuses is a 401, not an open socket", async () => {
    expect((await knock({ headers: { "sec-websocket-protocol": `assistant.v1, ticket.${"x".repeat(43)}` } })).status).toBe(401);
  });

  it("gate: refuses to start with a short key", () => {
    expect(() => createGate({ key: "short", target: new URL("http://127.0.0.1:1") })).toThrow();
  });
});
