"use client";

import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import { canShare, haptic, shareLink } from "@/lib/native-bridge";
import { cn } from "@/lib/utils";

/**
 * Opens the native share sheet for a link — in the iOS/Android app through the
 * bridge, in browsers that have Web Share (most phones) through
 * navigator.share. Renders nothing where neither exists (most desktops), so
 * it never shows a button that can't do anything.
 *
 * Decided after mount: share support is a client fact, and guessing it during
 * SSR would mismatch on hydration.
 */
export function ShareButton({
  url,
  title,
  label = "Share",
  className,
}: {
  url: string;
  title?: string;
  label?: string;
  className?: string;
}) {
  const [supported, setSupported] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only capability check
  useEffect(() => setSupported(canShare()), []);
  if (!supported) return null;

  return (
    <button
      type="button"
      title={label}
      onClick={async () => {
        if (await shareLink({ url, title })) haptic("light");
      }}
      className={cn(
        "chrome pressable inline-flex items-center justify-center text-faint touch:size-11 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
    >
      <Share2 className="size-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </button>
  );
}
