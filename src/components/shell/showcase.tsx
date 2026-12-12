"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Lock, Sparkles } from "lucide-react";
import { enterShowcase, exitShowcase } from "@/lib/actions/showcase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { isTouchDevice } from "@/lib/use-touch";

/** Dashboard button to enter showcase mode. */
export function ShowcaseToggle() {
  const router = useRouter();
  const { pending, run } = useAction();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        run(() => enterShowcase(), {
          success: "Showcase mode on. Showing demo data.",
          onSuccess: () => router.refresh(),
        })
      }
      className="pressable chrome inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:border-primary/40 hover:bg-raised hover:text-ink disabled:opacity-50 touch:min-h-11 touch:px-4"
    >
      <Sparkles className="size-3.5 text-faint" aria-hidden />
      Showcase mode
    </button>
  );
}

/**
 * The banner shown app-wide while in showcase mode. Exiting is gated by the
 * account password (verified server-side) so a client being shown the demo
 * can't flip back to real data.
 */
/**
 * `locked`: a store-review account (REVIEW_ACCOUNT_EMAILS) — it can never
 * leave demo data, so the exit control isn't offered at all.
 */
export function ShowcaseBanner({ locked = false }: { locked?: boolean }) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [prompting, setPrompting] = useState(false);
  const [password, setPassword] = useState("");
  const passwordRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (prompting && !isTouchDevice()) passwordRef.current?.focus();
  }, [prompting]);

  function exit() {
    run(() => exitShowcase(password), {
      success: "Back to real data.",
      onSuccess: () => {
        setPassword("");
        setPrompting(false);
        router.refresh();
      },
    });
  }

  return (
    // Sticky on desktop only. On a phone the nav bar is fixed at the top and
    // <main> already pads for it, so a second sticky bar would slide under it;
    // here the banner is ordinary content that scrolls away with the page.
    <div className="z-20 border-b border-amber/30 bg-amber/10 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-sm md:sticky md:top-0">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 md:px-8">
        <span className="flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] font-medium text-amber">
          <Eye className="size-3.5" aria-hidden />
          Showcase mode: everything you see is demo data.
        </span>

        {prompting ? (
          <form
            className="ms-auto flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              exit();
            }}
          >
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              // No auto-focus on touch (it would raise the keyboard before the
              // person asked to type); the field is 16px and 44px there.
              ref={passwordRef}
              enterKeyHint="go"
              autoComplete="current-password"
              className="h-7 w-40 touch:h-11 touch:min-w-0 touch:flex-1 touch:text-base"
            />
            <Button type="submit" variant="primary" size="sm" disabled={pending || !password}>
              Exit
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setPrompting(false);
                setPassword("");
              }}
            >
              Cancel
            </Button>
          </form>
        ) : locked ? null : (
          <button
            type="button"
            onClick={() => setPrompting(true)}
            className="pressable chrome ms-auto inline-flex items-center gap-1.5 rounded-md border border-amber/40 px-2.5 py-1 text-xs font-medium text-amber transition-colors hover:bg-amber/15 touch:min-h-11 touch:px-3.5"
          >
            <Lock className="size-3" aria-hidden />
            Exit showcase
          </button>
        )}
      </div>
    </div>
  );
}
