import * as Sentry from "@sentry/nextjs";

/**
 * Sentry is completely inert unless SENTRY_DSN is set: no init, no network.
 * Runs once per server runtime (nodejs and edge).
 */
export async function register() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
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

// Without a client (no DSN) this is a no-op.
export const onRequestError = Sentry.captureRequestError;
