import { ThreadSkeleton } from "@/components/messages/skeleton";

/**
 * The thread pane while it loads.
 *
 * The app-wide fallback ((app)/loading.tsx) covers the way INTO Messages; this
 * segment keeps its own boundary for switching between threads. It sits inside
 * messages/layout.tsx, below the conversation list, so a thread switch replaces
 * only the right-hand pane: the list beside it never blinks, and the thread's
 * shape shows at once instead of the old conversation staying on screen.
 *
 * The shape itself (and why it has no phone header of its own) is in
 * components/messages/skeleton.tsx, shared with the app-wide fallback, which
 * draws the same pane when a thread is opened from outside Messages.
 */
export default function Loading() {
  return <ThreadSkeleton />;
}
