"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Copy, KeyRound, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ConfirmSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/lib/use-action";
import { useConfirm } from "@/lib/use-confirm";
import { createKey, revokeKey } from "@/lib/actions/api-keys";
import { formatDateTR } from "@/lib/fin/format";

export type KeyRow = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  mine: boolean;
};

const day = (iso: string) =>
  formatDateTR(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(iso)));

function RevokeButton({ row }: { row: KeyRow }) {
  const router = useRouter();
  const { pending, run } = useAction();
  const confirm = useConfirm(
    () => run(() => revokeKey(row.id), { success: "Key revoked.", onSuccess: () => router.refresh() }),
    3000,
    { title: `Revoke “${row.name}”?`, confirmLabel: "Revoke", message: "Anything using this key stops working immediately." }
  );
  return (
    <>
      <Button variant="danger" size="sm" disabled={pending} onClick={confirm.trigger}>
        {confirm.armed ? "Click again to revoke" : "Revoke"}
      </Button>
      <ConfirmSheet {...confirm.sheetProps} />
    </>
  );
}

type Scope = { key: string; needs?: string; label: string };
const PLATFORM: Scope[] = [
  { key: "platform:read", label: "Read everything you can open" },
  { key: "platform:write", needs: "platform:read", label: "Add, change and delete" },
  { key: "secrets:read", needs: "platform:read", label: "Read stored passwords and test logins" },
];
const FINANCE: Scope[] = [
  { key: "finance:read", label: "Read finance" },
  { key: "finance:write", needs: "finance:read", label: "Record finance entries" },
];
const SCOPE_NAME: Record<string, string> = {
  "platform:read": "read",
  "platform:write": "write",
  "secrets:read": "passwords",
  "finance:read": "finance",
  "finance:write": "finance write",
};

export function ApiKeysPanel({
  keys,
  origin,
  platform,
  finance,
}: {
  keys: KeyRow[];
  origin: string;
  platform: boolean;
  finance: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { pending } = useAction();
  const [name, setName] = useState("");
  // Only reading is on to begin with; everything stronger is a choice.
  const [scopes, setScopes] = useState<string[]>([platform ? "platform:read" : "finance:read"]);
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<{ plain: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function create() {
    setCreating(true);
    const res = await createKey({ name, scopes });
    setCreating(false);
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    setFresh({ plain: res.plain, name: res.name });
    setName("");
    setCopied(false);
    router.refresh();
  }

  /** Writing without reading makes no sense, so one brings the other along. */
  function toggle(scope: Scope, on: boolean) {
    const all = [...PLATFORM, ...FINANCE];
    setScopes((now) =>
      on
        ? [...new Set([...now, scope.key, ...(scope.needs ? [scope.needs] : [])])]
        : now.filter((s) => s !== scope.key && all.find((x) => x.key === s)?.needs !== scope.key)
    );
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the key and copy it by hand.");
    }
  }

  return (
    <div className="grid max-w-3xl gap-6">
      {fresh && (
        <Panel className="border-amber/40">
          <div className="space-y-3 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-amber">
              <AlertTriangle className="size-4" aria-hidden />
              Copy “{fresh.name}” now. It is shown once and can&apos;t be retrieved later.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-md border border-line bg-raised px-3 py-2 font-mono text-xs text-ink select-all">
                {fresh.plain}
              </code>
              <Button variant="outline" onClick={() => copy(fresh.plain)}>
                {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setFresh(null)}>
              I&apos;ve saved it
            </Button>
          </div>
        </Panel>
      )}

      <Panel>
        <PanelHeader title="New key" summary="Sent as Authorization: Bearer <key>" />
        <div className="grid gap-4 p-4">
          <Field label="Name" htmlFor="key-name" hint="So you can tell keys apart later, e.g. “Claude on my laptop”.">
            <Input
              id="key-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim() && scopes.length > 0 && !creating) void create();
              }}
            />
          </Field>
          <fieldset className="flex flex-col items-start gap-2 touch:gap-0">
            <legend className="mb-2 text-[calc(13px*var(--text-scale,1))] font-medium text-muted">It may</legend>
            {[...(platform ? PLATFORM : []), ...(finance ? FINANCE : [])].map((s) => (
              <Checkbox
                key={s.key}
                label={s.label}
                checked={scopes.includes(s.key)}
                onChange={(e) => toggle(s, e.target.checked)}
              />
            ))}
          </fieldset>
          <div>
            <Button variant="primary" disabled={creating || pending || !name.trim() || scopes.length === 0} onClick={create}>
              {creating && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
              Create key
            </Button>
          </div>
          <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
            For Claude, as a custom connector:{" "}
            <span className="select-all break-all font-mono text-muted">{origin}/api/mcp</span>
            <br />
            For programs, starting with the list of everything the key opens:{" "}
            <span className="select-all break-all font-mono text-muted">{origin}/api/v1</span>
          </p>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Keys" />
        {keys.length === 0 ? (
          <EmptyState icon={KeyRound} title="No keys yet" hint="Create one, then paste it into Claude's custom connector." />
        ) : (
          <ul className="divide-y divide-line">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="truncate text-sm font-medium text-ink">{k.name}</p>
                  <p className="font-mono text-xs text-faint">{k.prefix}…</p>
                  <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
                    Created <span className="tabular-nums">{day(k.createdAt)}</span> · Last used{" "}
                    <span className="tabular-nums">{k.lastUsedAt ? day(k.lastUsedAt) : "never"}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {k.scopes.map((s) => (
                    <Badge key={s} tone={s.endsWith(":write") || s === "secrets:read" ? "amber" : "neutral"}>
                      {SCOPE_NAME[s] ?? s}
                    </Badge>
                  ))}
                  {k.revokedAt && <Badge tone="danger">Revoked</Badge>}
                </div>
                {!k.revokedAt && k.mine && <RevokeButton row={k} />}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
