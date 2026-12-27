import "server-only";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext, getUserId, type SessionContext } from "@/lib/data/session";
import { BrainError, brainConfigFromEnv, createBrainClient, type BrainClient } from "./brain";

/**
 * The admin gate for the assistant panel.
 *
 * Admins only (`profiles.is_admin`, read as the user, the same flag RLS checks
 * through private.is_admin()), and never in showcase, where the person at the
 * screen is a guest. Team members without admin get a 404, so they can't
 * tell the panel exists. The brain checks the same flag again on every request.
 */
function allowed(ctx: SessionContext): boolean {
  return ctx.isAdmin && ctx.kind === "member" && !ctx.showcase;
}

export async function requireAssistantPage() {
  const ctx = await getSessionContext();
  if (!allowed(ctx)) notFound();
  return ctx;
}

/** Whether the signed-in user may see the panel, without redirecting. For nav. */
export async function canUseAssistant(): Promise<boolean> {
  return allowed(await getSessionContext());
}

/**
 * For route handlers and server actions: the gate, plus a brain client that
 * forwards the caller's own Kagu OS access token. Throws a BrainError instead
 * of redirecting.
 */
export async function assistantBrain(): Promise<{ brain: BrainClient; userId: string }> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) throw new BrainError("unauthorized", "Sign in to Kagu OS.", 401);

  const ctx = await getSessionContext();
  if (!allowed(ctx)) throw new BrainError("forbidden", "Only admins can use the assistant.", 403);

  // The proxy has already refreshed the session on this request, so the
  // access token is current. getClaims() above verified it.
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new BrainError("unauthorized", "Sign in to Kagu OS again.", 401);

  return { brain: createBrainClient(brainConfigFromEnv(), accessToken), userId };
}
