import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The service worker must never be served stale from an HTTP cache, or a
  // fix to it can take up to a day to reach installed devices.
  async headers() {
    return [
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

export default nextConfig;
