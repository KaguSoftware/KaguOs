"use client";

import { useCallback } from "react";
import { useToast } from "@/components/ui/toast";
import { redirectTarget } from "@/lib/redirect-target";

/**
 * Run a server action and get its result, or null once the failure has been
 * toasted. It never throws, so whatever the caller locked while waiting always
 * unlocks, even when the connection drops.
 */
export function useAttempt() {
  const { error: toastError } = useToast();
  return useCallback(
    async <T extends { ok: boolean; message: string }>(
      action: () => Promise<T | null>
    ): Promise<T | null> => {
      try {
        const result = await action();
        if (result?.ok) return result;
        toastError(result?.message ?? "Something went wrong. Please try again.");
      } catch (error) {
        // A redirect rejects too, while the page is already changing.
        if (redirectTarget(error) === null) {
          toastError("Something went wrong. Please try again.");
        }
      }
      return null;
    },
    [toastError]
  );
}
