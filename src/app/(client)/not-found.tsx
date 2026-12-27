import { cookies } from "next/headers";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { dict } from "@/lib/i18n";
import { LOCALE_COOKIE, parseLocale } from "@/lib/locale";

export default async function PortalNotFound() {
  const t = dict(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));
  return (
    <EmptyState
      icon={SearchX}
      title={t.notFoundTitle}
      hint={t.notFoundHint}
      action={<LinkButton href="/portal" variant="outline">{t.notFoundHome}</LinkButton>}
    />
  );
}
