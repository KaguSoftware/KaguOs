import type { Metadata } from "next";
import { FileText, LifeBuoy, Scale, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { canAccess, getSessionContext } from "@/lib/data/session";
import { isTeamMember } from "@/lib/agreed/access";
import { getPresence } from "@/lib/data/presence";
import { getPulse } from "@/lib/data/pulse";
import { dict } from "@/lib/i18n";
import { moreItems } from "@/lib/nav-groups";
import { accentMix, accentVar } from "@/lib/section-accent";
import { SearchCell, SignOutCell, StatusCell, TeamCell } from "./cells";

export const metadata: Metadata = { title: "More" };

/**
 * The phone's More tab: everything that isn't one of the four tab jobs, as an
 * iOS grouped list. It replaces what the old full-screen phone menu carried
 * beyond the sections: the assistant (admins) or Urgent (members), Learn,
 * Admin, your account and status, the team, search, sign-out and the legal
 * links (which the stores want reachable from inside the app).
 *
 * The same access rules as the sidebar (lib/nav-groups.ts). It's a real route
 * rather than a sheet, so it has a URL, a back stack and a scroll position. The
 * desktop rail doesn't link here, but the route renders the same list there.
 */
export default async function MorePage() {
  const ctx = await getSessionContext();
  // Both cache()-deduped against the layout's own calls this request.
  const [presence, pulse, team_] = await Promise.all([
    getPresence(ctx),
    getPulse(ctx),
    isTeamMember(ctx),
  ]);
  const items = moreItems({
    sections: [...ctx.sections],
    isAdmin: ctx.isAdmin,
    showcase: ctx.showcase,
    team: team_,
  });
  const canStatus = canAccess(ctx, "status");
  const team = canStatus && presence && presence.length > 0 ? presence : null;
  const hasMe = !!team?.some((p) => p.id === ctx.userId);
  const name = ctx.profile.full_name;
  const email = ctx.profile.email;
  const t = dict("en");

  const legal = [
    { href: "/privacy", label: t.legalPrivacy, icon: Scale },
    { href: "/terms", label: t.legalTerms, icon: FileText },
    { href: "/support", label: t.legalSupport, icon: LifeBuoy },
    { href: "/delete-account", label: t.legalDeleteAccount, icon: Trash2 },
  ];

  return (
    <div className="mx-auto w-full max-w-xl">
      <PageHeader title="More" />
      <div className="space-y-6">
        <ListGroup>
          {items.map((item) => {
            const Icon = item.icon;
            const stat = item.section ? pulse.stats[item.section] : undefined;
            return (
              <ListCell
                key={item.href}
                href={item.href}
                title={item.label}
                // A section's own icon may carry its hue (DESIGN.md), on a
                // faint tile of the same hue.
                leading={
                  <span
                    className="grid size-7 place-items-center rounded-md"
                    style={{ backgroundColor: accentMix(item.accent, 14) }}
                  >
                    <Icon
                      className="size-4"
                      style={{ color: accentVar(item.accent) }}
                      aria-hidden
                    />
                  </span>
                }
                trailing={
                  stat && stat.weight > 0 ? (
                    <span>
                      <span className="font-mono tabular-nums text-ink">{stat.value}</span>{" "}
                      {stat.label}
                    </span>
                  ) : undefined
                }
              />
            );
          })}
        </ListGroup>

        <ListGroup>
          <ListCell
            href="/account"
            title={name || email}
            subtitle={name ? email : "Account"}
            leading={
              <span className="grid size-7 place-items-center rounded-full bg-raised text-[calc(11px*var(--text-scale,1))] font-medium text-muted">
                {(name || email).slice(0, 2).toUpperCase()}
              </span>
            }
          />
          {team && hasMe && <StatusCell people={team} meId={ctx.userId} />}
          {team && <TeamCell people={team} meId={ctx.userId} />}
          <SearchCell />
        </ListGroup>

        <ListGroup>
          <SignOutCell />
        </ListGroup>

        <ListGroup header="About">
          {legal.map(({ href, label, icon: Icon }) => (
            <ListCell
              key={href}
              href={href}
              title={label}
              leading={
                <span className="grid size-7 place-items-center rounded-md bg-raised text-muted">
                  <Icon className="size-4" aria-hidden />
                </span>
              }
            />
          ))}
        </ListGroup>
      </div>
    </div>
  );
}
