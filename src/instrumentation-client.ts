// Browser-side Sentry, in a chunk of its own: it is about a sixth of the app's
// JavaScript, so it is fetched only where a DSN is set, and never holds up a
// page. NEXT_PUBLIC_* is inlined at build time, so the DSN must be present when
// `next build` runs. Unset = no download, no network.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

let sentry: typeof import("@sentry/nextjs") | null = null;

if (dsn) {
  import("@sentry/nextjs").then(
    (loaded) => {
      loaded.init({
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
      sentry = loaded;
    },
    () => {
      // Error reporting that can't load must not become an error of its own.
    }
  );
}

export function onRouterTransitionStart(url: string, navigationType: string) {
  sentry?.captureRouterTransitionStart(url, navigationType);
}
