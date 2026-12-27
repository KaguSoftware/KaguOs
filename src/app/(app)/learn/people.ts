import { memberColorCss } from "@/lib/colors";
import { demoName } from "@/lib/data/members";
import { rowsOrThrow } from "@/lib/data/query";
import type { SessionContext } from "@/lib/data/session";

export type LearnPerson = {
  id: string;
  name: string;
  color: string;
  /** Can open Learn: a membership row, or an admin, who needs none. */
  hasLearn: boolean;
};

/**
 * Every teammate, marked with whether they can open Learn. All of them, not
 * just the ones who can: a participant keeps their lane after losing access,
 * and callers only know the participants once the same wave has landed.
 *
 * Showcase gets stand-in names, as in getMembersMap.
 */
export async function getLearnRoster(ctx: SessionContext): Promise<LearnPerson[]> {
  const [profiles, memberships] = await Promise.all([
    rowsOrThrow(
      ctx.supabase
        .from("profiles")
        .select("id, full_name, email, color, is_admin")
        .eq("kind", "member"),
      "learn roster: profiles"
    ),
    rowsOrThrow(
      ctx.supabase.from("section_memberships").select("user_id").eq("section", "learn"),
      "learn roster: memberships"
    ),
  ]);
  const learn = new Set(memberships.map((m) => m.user_id));

  return profiles
    .map((p) => ({
      id: p.id,
      name: ctx.showcase ? demoName(p.id) : p.full_name || p.email,
      color: memberColorCss(p.id, p.color),
      hasLearn: Boolean(p.is_admin) || learn.has(p.id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
