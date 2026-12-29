import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";

/** Routes anyone may open, signed in or not. Keep in step with app/(public). */
const PUBLIC_PATHS = ["/privacy", "/terms", "/support", "/delete-account"];

/** Endpoints that authenticate themselves (bearer API key / CRON_SECRET / GitHub's workflow token), or are public probes (/api/health), not by session cookie. */
const SELF_AUTH_PATHS = ["/api/health", "/api/mcp", "/api/v1", "/api/cron/", "/api/system/report", "/.well-known/oauth-protected-resource"];

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Do not run code between createServerClient and this call — it refreshes the
  // auth token, and anything in between risks random logouts.
  //
  // getClaims() (not getUser()) is deliberate and load-bearing: it calls
  // getSession() internally, which reads the cookies and refreshes an expired
  // token exactly like getUser() did — but it then verifies the JWT LOCALLY
  // against the project's ES256 JWKS instead of paying an auth-server
  // round-trip. That round-trip cost ~305ms (Tokyo db) on EVERY request in the
  // app, serially, before any page could start rendering.
  //
  // The local path depends on the project using ASYMMETRIC (ES256) JWT keys.
  // If it ever reverts to a legacy HS256 shared secret, getClaims() falls back
  // to a network getUser() on its own — correct, just slower again.
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims.sub ? claims.claims : null;

  const { pathname } = request.nextUrl;
  const isLoginPage = pathname.startsWith("/login");

  // Legal and support pages (app/(public)) are open to everyone: store
  // reviewers and not-yet-signed-in people must be able to read the privacy
  // policy. Unlike /login, signed-in users are NOT bounced away from them.
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return supabaseResponse;
  }

  if (SELF_AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`))) {
    return supabaseResponse;
  }

  // fetch() would follow a redirect and hand the caller the login page's HTML.
  if (!user && pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: { code: "unauthorized", message: "Sign in to Kagu OS again." } },
      { status: 401 }
    );
  }

  if (!user && !isLoginPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && isLoginPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
