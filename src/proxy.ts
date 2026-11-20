import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static assets. The PWA files are public too: browsers
    // fetch the manifest and service worker without the session cookie, and
    // redirecting them to /login would break install and SW registration.
    // `.well-known` holds the iOS/Android deep-link verification files, which
    // Apple's and Google's crawlers fetch with no session at all.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|\\.well-known/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
