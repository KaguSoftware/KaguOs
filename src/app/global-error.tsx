"use client";

import * as Sentry from "@sentry/nextjs";
import NextError from "next/error";
import { useEffect } from "react";

/** Last-resort boundary (root layout failures). Reports to Sentry when enabled. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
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
