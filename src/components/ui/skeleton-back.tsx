"use client";

import { useRouter } from "next/navigation";

/**
 * The client half of the skeleton kit (components/ui/skeletons.tsx): the one
 * control in a loading screen that has to work, the phone bar's leading
 * button. It undoes the navigation that is loading, which is what tapping it
 * means while the next screen hasn't arrived.
 *
 * `data-nav-back` like the real ones (PageHeader's chevron, CreatePage's
 * Cancel), so the shell hides the section switcher for exactly as long as the
 * real screen will.
 */
export function NavCancelButton({ label }: { label: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      data-nav-back
      onClick={() => router.back()}
      className="chrome pressable pointer-events-auto h-11 shrink-0 rounded-full px-3 text-[calc(16px*var(--text-scale,1))] text-ink"
    >
      {label}
    </button>
  );
}

/** `router.back`, for a skeleton's back chevron when the parent href isn't known. */
export function useSkeletonBack() {
  const router = useRouter();
  return () => router.back();
}
