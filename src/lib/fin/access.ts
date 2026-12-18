import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getSessionContext, isClient, type SessionContext } from "@/lib/data/session";

/**
 * Finance v2 access — `fin_members` and nothing else.
 *
 * Deliberately NOT canAccess(): that lets every admin and every showcase
 * session in, and finance is private to the two people in `fin_members`
 * (docs/finance-v2/PLAN.md D2). The database enforces the same rule through
 * RLS (`private.is_fin_member()`); this copy exists so a non-member never sees
 * the nav item or a page shell.
 *
 * RLS only returns your own row to a member and nothing to anyone else, so
 * "did the select come back with a row" IS the membership test.
 *
 * ⚠️ A failed read answers FALSE, not a throw. Code ships to main before the
 * 0091 migration is applied to prod; until then `fin_members` doesn't exist,
 * and that must read as "nobody is a member" (no nav item, /finance 404s)
 * rather than crash the app shell for the whole company.
 */
export const isFinanceMember = cache(async function isFinanceMember(
  ctx: SessionContext
): Promise<boolean> {
  if (isClient(ctx) || ctx.showcase) return false;
  const { data, error } = await ctx.supabase
    .from("fin_members")
    .select("user_id")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error) return false;
  return data !== null;
});

/**
 * Page guard for everything under /finance. A non-member gets a 404, not a
 * redirect: a redirect would confirm the page exists.
 */
export async function requireFinance(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!(await isFinanceMember(ctx))) notFound();
  return ctx;
}

/**
 * Mutating server-action guard. Returns null when allowed, otherwise an error
 * result the action returns as-is:
 *
 *   const stop = await blockIfNotFinance(); if (stop) return stop;
 */
export async function blockIfNotFinance(): Promise<{ ok: false; error: string } | null> {
  const ctx = await getSessionContext();
  return (await isFinanceMember(ctx))
    ? null
    : { ok: false, error: "Finance is limited to its members." };
}
