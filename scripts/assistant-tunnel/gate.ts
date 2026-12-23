/**
 * The gate in front of the assistant brain on Majed's Mac.
 *
 *   Kagu OS on Vercel ──▶ Tailscale Funnel (https) ──▶ this gate (127.0.0.1:8789) ──▶ brain (127.0.0.1:8787)
 *
 * Tailscale Funnel puts the Mac on the public internet, so the gate does what
 * a Cloudflare Access service token would: it lets a request through only
 * when it carries the gate key (which only Kagu OS's server has, in Vercel's
 * env), and only to /health and /v1/. Everything else gets a 403 or 404 and
 * never reaches the brain. The brain still checks the Kagu OS login on every
 * /v1 request. The MCP port (8788) is never reachable through here.
 *
 * One way in needs no gate key, because a browser opens it and must never have
 * the key: a WebSocket at exactly GET /v1/socket, from a Kagu OS page (Origin),
 * carrying a ticket. Kagu OS's server gets the ticket from the brain with the
 * gate key and the admin's own login; it is random, for one person, works once
 * and only for 30 seconds. The gate checks its shape, the brain checks the
 * ticket. Every other upgrade is refused.
 *
 * Run: node scripts/assistant-tunnel/gate.ts (Node 24 runs TypeScript as is).
 * The key is read from the macOS Keychain (service "assistant-gate") or from
 * ASSISTANT_GATE_KEY. GATE_ORIGINS (comma separated) replaces the pages a
 * socket may come from. No dependencies, so it can be copied anywhere.
 */
import { execFileSync } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
import type { Duplex } from "node:stream";
import { fileURLToPath } from "node:url";

export const GATE_HEADER = "x-assistant-gate-key";
const ALLOWED_PATH = /^\/(health$|v1\/)/;

export const SOCKET_PATH = "/v1/socket";
export const DEFAULT_ORIGINS = ["https://kagu-os.vercel.app"];
/** The brain's protocol name, then the ticket. A header, so no log keeps it as part of an address. */
const SOCKET_PROTOCOLS = /^assistant\.v1, ?ticket\.[A-Za-z0-9_-]{43}$/;
/** All that is passed on with an upgrade: no cookies, no authorization, nothing a stranger adds. */
const SOCKET_HEADERS = ["upgrade", "connection", "sec-websocket-key", "sec-websocket-version", "sec-websocket-protocol"];
/** Anyone can knock, so only so many may wait for the brain's answer at once, and not for long. */
const MAX_KNOCKS = 20;
const KNOCK_MS = 5_000;

const digest = (value: string) => createHash("sha256").update(value).digest();

type GateOptions = { key: string; target: URL; origins?: string[] };

export function createGate({ key, target, origins = DEFAULT_ORIGINS }: GateOptions): http.Server {
  if (key.length < 32) throw new Error("The gate key must be at least 32 characters.");
  const want = digest(key);

  const server = http.createServer((req, res) => {
    const given = req.headers[GATE_HEADER];
    if (typeof given !== "string" || !timingSafeEqual(digest(given), want)) {
      res.writeHead(403, { "content-type": "text/plain" }).end("Forbidden");
      return;
    }

    const path = (req.url ?? "/").split("?")[0];
    if (!ALLOWED_PATH.test(path) || /\.\.|%2e|\\/i.test(path)) {
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
      return;
    }

    const headers: http.OutgoingHttpHeaders = { ...req.headers, host: target.host };
    delete headers[GATE_HEADER];

    const upstream = http.request(
      { hostname: target.hostname, port: target.port, method: req.method, path: req.url, headers },
      (answer) => {
        // Streams as it arrives, so the brain's chat events reach the phone live.
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (res.headersSent) res.destroy();
      else res.writeHead(502, { "content-type": "text/plain" }).end("The brain isn't running");
    });
    // If Kagu OS hangs up (the user pressed Stop), stop the brain's turn too.
    res.on("close", () => upstream.destroy());
    req.pipe(upstream);
  });

  let knocks = 0;
  server.on("upgrade", (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.on("error", () => socket.destroy());

    const allowed =
      req.method === "GET" &&
      req.url === SOCKET_PATH &&
      req.headers.upgrade?.toLowerCase() === "websocket" &&
      origins.includes(req.headers.origin ?? "") &&
      SOCKET_PROTOCOLS.test(req.headers["sec-websocket-protocol"] ?? "");
    if (!allowed) return refuse("403 Forbidden");
    if (knocks >= MAX_KNOCKS) return refuse("503 Service Unavailable");

    knocks++;
    let waiting = true;
    const answered = () => {
      if (waiting) knocks--;
      waiting = false;
    };
    const headers: http.OutgoingHttpHeaders = { host: target.host };
    for (const name of SOCKET_HEADERS) headers[name] = req.headers[name];
    const upstream = http.request({ hostname: target.hostname, port: target.port, method: "GET", path: SOCKET_PATH, headers });
    upstream.setTimeout(KNOCK_MS, () => upstream.destroy(new Error("no answer")));
    upstream.on("error", () => {
      answered();
      if (socket.writable) refuse("502 Bad Gateway");
    });
    // The brain said no: a used, late or made-up ticket.
    upstream.on("response", (answer) => {
      answered();
      answer.resume();
      refuse(answer.statusCode === 401 ? "401 Unauthorized" : "502 Bad Gateway");
    });
    upstream.on("upgrade", (answer, brain: Duplex, first: Buffer) => {
      answered();
      upstream.setTimeout(0);
      const lines = Object.entries(answer.headers).map(([name, value]) => `${name}: ${String(value)}`);
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lines.join("\r\n")}\r\n\r\n`);
      if (first.length) socket.write(first);
      if (head.length) brain.write(head);
      brain.on("error", () => socket.destroy());
      // Either side hanging up ends both.
      brain.on("close", () => socket.destroy());
      socket.on("close", () => brain.destroy());
      brain.pipe(socket).pipe(brain);
    });
    socket.on("close", () => {
      if (waiting) upstream.destroy();
    });
    upstream.end();
  });
  return server;
}

function keyFromKeychain(): string | undefined {
  try {
    return execFileSync("/usr/bin/security", ["find-generic-password", "-s", "assistant-gate", "-w"], { encoding: "utf8" }).trim();
  } catch {
    return undefined;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const key = process.env.ASSISTANT_GATE_KEY || keyFromKeychain();
  if (!key) {
    console.error('No gate key. Add one to the Keychain: security add-generic-password -s assistant-gate -a "$USER" -w');
    process.exit(1);
  }
  const port = Number(process.env.GATE_PORT ?? 8789);
  const target = new URL(process.env.BRAIN_URL ?? "http://127.0.0.1:8787");
  const origins = process.env.GATE_ORIGINS?.split(",").map((o) => o.trim()).filter(Boolean);
  createGate({ key, target, ...(origins?.length ? { origins } : {}) }).listen(port, "127.0.0.1", () => {
    console.log(`assistant gate: 127.0.0.1:${port} → ${target.origin} (only /health and /v1/, and a ticketed WebSocket at ${SOCKET_PATH})`);
  });
}
