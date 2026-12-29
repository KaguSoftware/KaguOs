"use client";

import NextError from "next/error";
import { useEffect } from "react";

/** Last-resort boundary (root layout failures). Reports to Sentry when enabled. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    // Loaded here, not at the top: this file is in every page's JavaScript.
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
    import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error), () => {});
  }, [error]);

  return (
    <html lang="en">
      <body>
        {/* statusCode 0 renders Next's generic message. */}
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
