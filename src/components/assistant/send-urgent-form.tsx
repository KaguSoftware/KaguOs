"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { sendUrgentAlert } from "@/lib/actions/assistant";

/** Any team member: buzz Majed's phone. Use for things that can't wait for chat. */
export function SendUrgentForm() {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await sendUrgentAlert(message, window.location.pathname === "/urgent" ? "/" : window.location.pathname).catch(
            () => ({ ok: false as const, message: "Couldn't send the alert. Try again." }),
          );
          if (!result.ok) {
            toast.error(result.message);
            return;
          }
          setMessage("");
          toast.success(result.message);
        });
      }}
    >
      <label htmlFor="urgent-message" className="block text-[calc(13px*var(--text-scale,1))] text-muted">
        What&rsquo;s urgent?
      </label>
      <textarea
        id="urgent-message"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={500}
        rows={3}
        required
        placeholder="The client site is down"
        className="w-full rounded-lg border border-line bg-raised px-3 py-2 text-[calc(16px*var(--text-scale,1))] text-ink touch:min-h-11 placeholder:text-faint focus:border-primary-dim focus:outline-none"
      />
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="text-xs text-faint">Goes straight to Majed&rsquo;s phone as a push. At most 5 every 10 minutes.</p>
        <Button type="submit" variant="danger" disabled={pending || !message.trim()} className="max-md:w-full">
          {pending ? "Sending…" : "Send urgent"}
        </Button>
      </div>
    </form>
  );
}
