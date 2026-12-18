"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { saveBlob } from "@/lib/native-bridge";

/** Fetches a CSV route handler and saves it (works in the native shell too). */
export function ExportCsvButton({
  href,
  filename,
  label = "Export CSV",
  disabled,
}: {
  href: string;
  filename: string;
  label?: string;
  disabled?: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const res = await fetch(href, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      saveBlob(await res.blob(), filename);
    } catch {
      toast.error("The export failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="ghost" size="sm" onClick={download} disabled={disabled || busy} aria-busy={busy}>
      {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
      {label}
    </Button>
  );
}
