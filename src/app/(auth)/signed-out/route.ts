import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Where getSessionContext sends a valid login whose account no longer exists.
 * The proxy keeps anyone with a valid JWT off /login, so the auth cookies must
 * be cleared first, which a page render cannot do.
 *
 * It checks for itself that the profile is gone, so a link to this address
 * can't sign anybody out.
 */
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("session_context");
  if (error || (data as { profile: unknown } | null)?.profile) redirect("/");

  // signOut() keeps the cookies when the auth server can't be reached, and that
  // would restart the loop, so they are deleted by name as well.
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  const jar = await cookies();
  for (const { name } of jar.getAll()) {
    if (/^sb-.+-auth-token(\.\d+)?$/.test(name)) jar.delete(name);
  }
  redirect("/login");
}
