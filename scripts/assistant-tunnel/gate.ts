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
 * Run: node scripts/assistant-tunnel/gate.ts (Node 24 runs TypeScript as is).
 * The key is read from the macOS Keychain (service "assistant-gate") or from
 * ASSISTANT_GATE_KEY. No dependencies, so it can be copied anywhere.
 */
import { execFileSync } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";

export const GATE_HEADER = "x-assistant-gate-key";
const ALLOWED_PATH = /^\/(health$|v1\/)/;

const digest = (value: string) => createHash("sha256").update(value).digest();

export function createGate({ key, target }: { key: string; target: URL }): http.Server {
  if (key.length < 32) throw new Error("The gate key must be at least 32 characters.");
  const want = digest(key);

  return http.createServer((req, res) => {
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
  createGate({ key, target }).listen(port, "127.0.0.1", () => {
    console.log(`assistant gate: 127.0.0.1:${port} → ${target.origin} (only /health and /v1/)`);
  });
}
