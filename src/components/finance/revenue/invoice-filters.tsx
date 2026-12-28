"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { Button } from "@/components/ui/button";
import { INVOICE_STATUSES } from "@/lib/fin/types";
import { STATUS_LABEL } from "@/lib/fin/invoice-status";

/**
 * Filters live in the URL so a filtered list is shareable and survives a
 * refresh. The list is server-rendered; changing a filter replaces the URL and
 * the server re-renders it (no layout shift: the filter row keeps its height).
 */
export function InvoiceFilters({ clients }: { clients: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  function set(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    startTransition(() => router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false }));
  }

  const any = ["status", "client", "from", "to"].some((k) => params.get(k));

  return (
    <div
      className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-end"
      aria-busy={pending}
    >
      <Dropdown
        value={params.get("status") ?? ""}
        onChange={(v) => set("status", v)}
        options={[
          { value: "", label: "All statuses" },
          ...INVOICE_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
        ]}
        searchThreshold={0}
      />
      <Dropdown
        value={params.get("client") ?? ""}
        onChange={(v) => set("client", v)}
        options={[{ value: "", label: "All clients" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]}
        placeholder="All clients"
      />
      <DatePicker
        name="from"
        ariaLabel="Issued from"
        placeholder="Issued from"
        value={params.get("from") ?? ""}
        onChange={(v) => set("from", v)}
      />
      <DatePicker
        name="to"
        ariaLabel="Issued until"
        placeholder="Issued until"
        value={params.get("to") ?? ""}
        onChange={(v) => set("to", v)}
      />
      {/* Always rendered so the row never changes height; inert when nothing is set. */}
      <Button
        type="button"
        variant="ghost"
        // Two-up on a phone: a dead Clear button would cost the list a whole row.
        className={any ? "max-lg:col-span-2" : "max-lg:hidden"}
        disabled={!any}
        onClick={() => startTransition(() => router.replace(pathname, { scroll: false }))}
      >
        Clear
      </Button>
    </div>
  );
}
