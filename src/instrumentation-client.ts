import * as Sentry from "@sentry/nextjs";

// Browser-side Sentry. NEXT_PUBLIC_* is inlined at build time, so the DSN must
// be present when `next build` runs. Unset = no init, no network.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
    // @sentry/nextjs v11 replaced sendDefaultPii with dataCollection (most
    // categories default to ON), so switch off everything personal.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      databaseQueryData: false,
    },
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
