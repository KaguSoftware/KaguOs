"use server";

import { revalidatePath } from "next/cache";
import { createClient as createIsolatedClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { getSessionContext, isReviewAccount } from "@/lib/data/session";
import { createServiceClient } from "@/lib/supabase/service";
import { fail, type ActionResult } from "@/lib/action-result";

/** Enter showcase mode — the app flips to demo data everywhere. No gate. */
export async function enterShowcase(): Promise<ActionResult> {
  const ctx = await getSessionContext();
  const { error } = await ctx.supabase
    .from("profiles")
    .update({ showcase_mode: true })
    .eq("id", ctx.userId);
  if (error) return fail(error);

  revalidatePath("/", "layout");
  return { ok: true, message: "Showcase mode on — showing demo data." };
}

/**
 * Exit showcase mode — GATED by the account password so a client you're
 * demoing to can't flip back to real data. Verified server-side against
 * Supabase auth; the flag only clears on a correct password.
 */
export async function exitShowcase(password: string): Promise<ActionResult> {
  const ctx = await getSessionContext();
  // The App Store / Play review login is locked to demo data — no password
  // opens real data for it. Checked before the password so it isn't a way to
  // test guesses either. (session.ts pins ctx.showcase on for it as well.)
  if (isReviewAccount(ctx.profile.email)) {
    return fail("This is a review account — it can only show demo data.");
  }
  if (!password) return fail("Enter your password to exit.");

  // Verify the password with an ISOLATED client (no cookie persistence) so the
  // sign-in check never touches the real session tokens.
  const verifier = createIsolatedClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { error: authError } = await verifier.auth.signInWithPassword({
    email: ctx.profile.email,
    password,
  });
  if (authError) return fail("Incorrect password.");

  // Service role: the database refuses this write from a member with no
  // sections (0101), and the password was checked above.
  const { error } = await createServiceClient()
    .from("profiles")
    .update({ showcase_mode: false })
    .eq("id", ctx.userId);
  if (error) return fail(error);

  revalidatePath("/", "layout");
  return { ok: true, message: "Back to real data." };
}
