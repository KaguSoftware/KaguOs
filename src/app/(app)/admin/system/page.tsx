import type { Metadata } from "next";
import { CircleAlert, CircleCheck, CircleDashed, ServerCog } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { requireAdmin } from "@/lib/data/session";
import { CHECKS, CHECK_NAMES, type SystemCheck } from "@/lib/system/names";
import { cn, formatRelative } from "@/lib/utils";

export const metadata: Metadata = { title: "System checks" };

const T13 = "text-[calc(13px*var(--text-scale,1))]";

export default async function SystemPage() {
  const ctx = await requireAdmin();
  const { data, error } = await ctx.supabase
    .from("system_checks")
    .select("name,ok,detail,url,checked_at,last_ok_at");
  if (error) console.error("system_checks:", error.message);
  const byName = new Map(((data ?? []) satisfies SystemCheck[]).map((c) => [c.name, c]));

  return (
    <>
      <PageHeader
        title="System checks"
        back="/admin"
        description="The jobs that run on their own. Admins get a notification and an email when one breaks, and when it works again."
      />
      <Panel>
        {error ? (
          <EmptyState icon={ServerCog} title="Can't read the checks" hint="The database update for them may not be applied yet." />
        ) : (
          <ul>
            {CHECK_NAMES.map((name) => {
              const c = byName.get(name);
              const ok = c?.ok ?? null;
              const Icon = ok === null ? CircleDashed : ok ? CircleCheck : CircleAlert;
              return (
                <li key={name} className="flex items-start gap-3 border-b border-line px-4 py-3 last:border-b-0">
                  <Icon
                    className={cn("mt-0.5 size-4 shrink-0", ok === null ? "text-faint" : ok ? "text-primary-dim" : "text-danger")}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{CHECKS[name].label}</p>
                    <p className={cn(T13, "text-muted")}>{CHECKS[name].about}</p>
                    {ok === false && c?.detail && <p className={cn(T13, "mt-1 break-words text-danger")}>{c.detail}</p>}
                    {ok === false && c?.url && (
                      <a href={c.url} target="_blank" rel="noreferrer" className={cn(T13, "inline-flex items-center text-primary-dim hover:underline touch:min-h-11")}>
                        See what happened
                      </a>
                    )}
                  </div>
                  <p className={cn(T13, "shrink-0 text-right text-muted")}>
                    {ok === null ? "Not run yet" : ok ? "Working" : "Failing"}
                    {c?.last_ok_at && (
                      <span className="block text-faint">
                        {ok ? "" : "worked "}
                        {formatRelative(c.last_ok_at)}
                      </span>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
