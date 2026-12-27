import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getSessionContext } from "@/lib/data/session";
import { demoName } from "@/lib/data/members";
import { rowsOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  NameCell,
  NameForm,
  PasswordCell,
  PasswordForm,
} from "@/components/account/account-forms";
import { MyColorCell, MyColorForm } from "@/components/account/color-form";
import { ChatAlertsCells, ChatAlertsForm } from "@/components/account/alerts-form";
import { TextSizeForm } from "@/components/account/text-size-form";
import { Badge } from "@/components/ui/badge";
import { ListGroup } from "@/components/ui/list-cell";
import { SectionChip } from "@/components/ui/section-chip";
import { defaultColorKey, memberColorCss } from "@/lib/colors";
import { TEXT_SIZE_COOKIE, parseTextSize } from "@/lib/text-size";
import { type Section } from "@/lib/types";
import { AppSettingsCells, AppSettingsPanel } from "@/components/account/app-settings";
import { DeleteAccountCell, DeleteAccountForm } from "@/components/account/delete-account";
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
    name: ctx.showcase ? demoName(p.id) : p.full_name || p.email,
    css: memberColorCss(p.id, p.color),
  }));

  const color = ctx.profile.color ?? defaultColorKey(ctx.profile.id);

  const sections = (
    <>
      {ctx.isAdmin && <Badge tone="green">admin</Badge>}
      {[...ctx.sections].map((s) => (
        <SectionChip key={s} section={s as Section} />
      ))}
      {ctx.sections.size === 0 && !ctx.isAdmin && (
        <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
          No sections yet. An admin can add you.
        </p>
      )}
    </>
  );

  /*
   * Two trees, one per breakpoint, switched by CSS so the first paint is
   * already right. Below md the page is an iOS grouped list, one level under
   * the More tab's: settings that are a single choice sit inline (text size,
   * the alert toggles), and Name, Color and Password are rows that open a
   * sheet holding the form. From md up it's the panels it has always been.
   *
   * No element id exists in both: the phone's forms live in sheets (rendered
   * only while open) whose fields carry their own ids (account-forms.tsx).
   */
  return (
    <>
      <PageHeader title="Account" description={ctx.profile.email} back="/more" />

      <div className="space-y-6 md:hidden">
        {/* First: pinch-zoom is off app-wide, so this is how anyone makes
            text bigger and it has to be the easiest thing to find. */}
        <ListGroup header="Display">
          <div>
            <p className="chrome px-4 pt-3 text-[calc(16px*var(--text-scale,1))] text-ink">
              Text size
            </p>
            <TextSizeForm current={textSize} className="px-4 pb-3 pt-2.5" />
          </div>
        </ListGroup>

        <ListGroup header="Profile">
          <NameCell currentName={ctx.profile.full_name} />
          <MyColorCell
            current={color}
            css={memberColorCss(ctx.profile.id, ctx.profile.color)}
            teamColors={teamColors}
          />
          {!ctx.showcase && <PasswordCell />}
        </ListGroup>

        <ChatAlertsCells />

        <AppSettingsCells labels={appSettingsLabels(t)} />

        <ListGroup header="Your sections">
          <div className="flex flex-wrap gap-1.5 px-4 py-3">{sections}</div>
        </ListGroup>

        <ListGroup>
          <DeleteAccountCell
            labels={deleteAccountLabels(t)}
            title={t.accountDeleteTitle}
          />
        </ListGroup>
      </div>

      <div className="grid max-w-2xl gap-6 max-md:hidden">
        <Panel>
          <PanelHeader title="Profile" />
          <NameForm currentName={ctx.profile.full_name} />
        </Panel>
        <Panel>
          <PanelHeader title="Your color" />
          <MyColorForm current={color} teamColors={teamColors} />
        </Panel>
        <Panel>
          <PanelHeader title="Text size" />
          <TextSizeForm current={textSize} />
        </Panel>
        <Panel>
          <PanelHeader title="Message alerts" />
          <ChatAlertsForm />
        </Panel>
        {/* The password is what unlocks showcase, so a guest can't change it. */}
        {!ctx.showcase && (
          <Panel>
            <PanelHeader title="Password" />
            <PasswordForm />
          </Panel>
        )}
        <Panel>
          <PanelHeader title="Your sections" />
          <div className="flex flex-wrap gap-1.5 p-4">{sections}</div>
        </Panel>
        <AppSettingsPanel labels={appSettingsLabels(t)} />
        <Panel>
          <PanelHeader title={t.accountDeleteTitle} />
          <DeleteAccountForm labels={deleteAccountLabels(t)} />
        </Panel>
        {/* Legal links live on the phone More page; here on desktop only. */}
        <LegalLinks locale="en" />
      </div>
    </>
  );
}
