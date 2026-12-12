import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getSessionContext } from "@/lib/data/session";
import { rowsOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { NameForm, PasswordForm } from "@/components/account/account-forms";
import { MyColorForm } from "@/components/account/color-form";
import { ChatAlertsForm } from "@/components/account/alerts-form";
import { TextSizeForm } from "@/components/account/text-size-form";
import { Badge } from "@/components/ui/badge";
import { SectionChip } from "@/components/ui/section-chip";
import { defaultColorKey, memberColorCss } from "@/lib/colors";
import { TEXT_SIZE_COOKIE, parseTextSize } from "@/lib/text-size";
import { type Section } from "@/lib/types";
import { AppSettingsPanel } from "@/components/account/app-settings";
import { DeleteAccountForm } from "@/components/account/delete-account";
import { appSettingsLabels, deleteAccountLabels } from "@/components/account/labels";
import { LegalLinks } from "@/components/legal/legal-links";
import { dict } from "@/lib/i18n";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const ctx = await getSessionContext();
  // The team side has no locale; these strings are shared with the portal page.
  const t = dict("en");

  // Seeded from the cookie rather than from the DOM after mount, so the picker
  // shows the right option selected in its first paint — the same reason the
  // layout reads it (lib/text-size.ts). Already resolved for this request.
  const textSize = parseTextSize((await cookies()).get(TEXT_SIZE_COOKIE)?.value);

  // Everyone else's colors, so you can pick something that stands apart.
  const others = await rowsOrThrow(
    ctx.supabase
      .from("profiles")
      .select("id, full_name, email, color")
      // kind = 'member' (0062) — "everyone else" means the other seven, not a
      // client account whose colour you will never see next to your own.
      .eq("kind", "member")
      .neq("id", ctx.profile.id),
    "profiles"
  );

  const teamColors = others.map((p) => ({
    id: p.id,
    name: p.full_name || p.email,
    css: memberColorCss(p.id, p.color),
  }));

  return (
    <>
      <PageHeader title="Account" description={ctx.profile.email} back="/more" />
      <div className="grid max-w-2xl gap-6">
        <Panel>
          <PanelHeader title="Profile" />
          <NameForm currentName={ctx.profile.full_name} />
        </Panel>
        <Panel>
          <PanelHeader title="Your color" />
          <MyColorForm
            current={ctx.profile.color ?? defaultColorKey(ctx.profile.id)}
            teamColors={teamColors}
          />
        </Panel>
        {/* First on a phone: pinch-zoom is off app-wide, so this is how anyone
            makes text bigger and it has to be the easiest thing to find. */}
        <Panel className="max-md:-order-1">
          <PanelHeader title="Text size" />
          <TextSizeForm current={textSize} />
        </Panel>
        <Panel>
          <PanelHeader title="Message alerts" />
          <ChatAlertsForm />
        </Panel>
        <Panel>
          <PanelHeader title="Password" />
          <PasswordForm />
        </Panel>
        <Panel>
          <PanelHeader title="Your sections" />
          <div className="flex flex-wrap gap-1.5 p-4">
            {ctx.isAdmin && <Badge tone="green">admin</Badge>}
            {[...ctx.sections].map((s) => (
              <SectionChip key={s} section={s as Section} />
            ))}
            {ctx.sections.size === 0 && !ctx.isAdmin && (
              <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
                No sections yet — an admin can add you.
              </p>
            )}
          </div>
        </Panel>
        <AppSettingsPanel labels={appSettingsLabels(t)} />
        <Panel>
          <PanelHeader title={t.accountDeleteTitle} />
          <DeleteAccountForm labels={deleteAccountLabels(t)} />
        </Panel>
        {/* Legal links live on the phone More page; here on desktop only. */}
        <LegalLinks locale="en" className="max-md:hidden" />
      </div>
    </>
  );
}
