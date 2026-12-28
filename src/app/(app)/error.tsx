"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccentRule, RiseText } from "@/components/ui/rise-text";
import { buttonClasses } from "@/lib/utils";

/**
 * Section-level error boundary.
 *
 * The counterpart to `selectOrThrow`: queries now throw instead of rendering a
 * fake empty state, and this is what the throw lands on. Before this existed a
 * thrown error hit Next's unstyled default screen, which is why "throw" wasn't
 * a safe strategy on its own.
 *
 * ⚠️ In production Next redacts the real message server-side and gives the
 * client only `digest` — so this deliberately shows the DIGEST rather than
 * `error.message`, which would be an empty string in prod and read as a bug in
 * the error page itself. The digest is the key to find the real error in the
 * server logs. In dev the message survives, so it's shown when present.
 *
 * `retry`, not `reset`: reset re-renders the same failed payload, retry fetches
 * the segment again first.
 */
export default function SectionError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    // Surfacing it in the browser console too — during a dev drive this is
    // usually the fastest place to read the full stack.
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center md:px-4">
      <div className="w-full max-w-md rounded-lg border border-line bg-surface p-6">
        <div className="min-w-0">
          <AlertTriangle className="mb-3 size-5 text-danger" aria-hidden />
          <h1 className="text-[calc(28px*var(--text-scale,1))] leading-[1.02] font-semibold uppercase tracking-[-0.04em] text-ink md:text-[calc(34px*var(--text-scale,1))]">
            <RiseText>This section didn&apos;t load</RiseText>
          </h1>
          <AccentRule color="var(--danger)" />
          {/* Says what to do, without apologising or guessing at a cause. */}
          <p className="mt-3 text-sm text-muted">
            Something went wrong fetching the data, not an empty section. Try
            again; if it keeps happening, send the reference below to Parsa.
          </p>
        </div>

        {/* The reference. Mono + break-all because a digest is an opaque hash
            and a long dev message can be a full Postgres error. */}
        {(error.digest || error.message) && (
          <p className="mt-4 break-all rounded-md border border-line bg-raised px-3 py-2 font-mono text-[calc(11px*var(--text-scale,1))] text-faint">
            {error.digest ?? error.message}
          </p>
        )}

        <div className="mt-4 flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={() => retry()}>
            <RotateCw className="size-3.5" aria-hidden />
            Try again
          </Button>
          {/* A way out when trying again keeps failing. */}
          <Link href="/" className={buttonClasses("ghost", "sm")}>
            Go to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
