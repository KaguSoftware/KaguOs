import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",
  // Dev only: let a phone on the same Wi-Fi (http://192.168.x.x:3000) use the
  // dev server. Without this, Next blocks the hot-reload socket and dev
  // scripts for any host but localhost, so the page reload-loops and never
  // hydrates (login just refreshes). No effect on production builds.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  // The service worker must never be served stale from an HTTP cache, or a
  // fix to it can take up to a day to reach installed devices.
  async headers() {
    return [
      {
        // No other site may show KaguOS in a frame, and browsers don't guess file types.
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Apple requires JSON for this extensionless file (iOS universal links).
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  experimental: {
    agentUpgrade: "security",
    // Keep visited pages warm in the client router cache — section switches
    // feel instant while realtime/actions still refresh what matters.
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
};

// Wrapping is harmless without Sentry env vars: source-map upload only happens
// when SENTRY_AUTH_TOKEN (+ SENTRY_ORG/SENTRY_PROJECT) are set at build time.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
  telemetry: false,
});
