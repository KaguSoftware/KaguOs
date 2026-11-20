import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LegalPage } from "@/components/legal/legal-page";
import { legalDoc } from "@/lib/legal";
import { LOCALE_COOKIE, parseLocale } from "@/lib/locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return { title: legalDoc("deleteAccount", locale).title };
}

/** Public — see PUBLIC_PATHS in lib/supabase/proxy.ts and lib/legal.ts. */
export default function Page() {
  return <LegalPage doc="deleteAccount" />;
}
