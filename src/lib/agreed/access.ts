import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getSessionContext, isClient, type SessionContext } from "@/lib/data/session";

/**
 * Who may open Agreed: `team_members` and nobody else, admins included. The
 * same shape as lib/fin/access.ts; the database enforces it through
 * private.is_team_member() (0100), this copy keeps the nav item and the pages
 * away from everyone else.
 *
 * A failed read answers false: until 0100 is applied the table doesn't exist,
 * and that must read as "nobody", not crash the shell for the whole company.
 */
export const isTeamMember = cache(async function isTeamMember(
  ctx: SessionContext
): Promise<boolean> {
  if (isClient(ctx) || ctx.showcase) return false;
  const { data, error } = await ctx.supabase
    .from("team_members")
    .select("user_id")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  return !error && data !== null;
});

/** Page guard. A 404, not a redirect, which would confirm the page exists. */
export async function requireTeam(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!(await isTeamMember(ctx))) notFound();
  return ctx;
}
