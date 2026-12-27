import { cookies } from "next/headers";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { dict } from "@/lib/i18n";
import { LOCALE_COOKIE, parseLocale } from "@/lib/locale";

/** Addresses that match no route. Outside both shells, so "/" sorts out who is
    asking: a client lands on the portal, a teammate on the dashboard. */
export default async function NotFound() {
  const t = dict(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center">
      <EmptyState
        icon={SearchX}
        title={t.notFoundTitle}
        hint={t.notFoundHint}
        action={<LinkButton href="/" variant="outline">{t.notFoundHome}</LinkButton>}
      />
    </main>
  );
}
