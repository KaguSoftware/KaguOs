"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Pin, PinOff } from "lucide-react";
import { setDebugBoardOrder } from "@/lib/actions/debug-boards";
import { CreateOverlay } from "@/components/ui/create";
import { MoreButton } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import type { BoardProject } from "@/components/debug/board";

/** Row icon buttons: 20px under a mouse, 44px (without growing the row) on touch. */
const ROW_ICON =
  "chrome pressable rounded p-1 text-faint transition-colors hover:text-ink disabled:opacity-30 touch:-my-2 touch:grid touch:size-11 touch:place-items-center touch:p-0 touch:[&>svg]:size-4";

/**
 * Admin editor for the board rail's order.
 *
 * Two lists, mirroring the rail's own rule: PINNED boards render first in the
 * order set here; everything else auto-sorts by open task count. Pin/unpin and
 * up/down arrows, not drag-and-drop — nothing in this app drags, and the
 * up/down vocabulary already exists in the focus editor.
 *
 * Every change writes immediately (optimistic local state, error toast on
 * reject) — there's no Save button to forget, same contract as reordering
 * focus items. Hence `closeLabel="Done"` on the phone's top bar.
 *
 * Touch: the three 20px row icons (up / down / unpin) become one 44px ⋯
 * that opens an action sheet; the lone Pin button grows to 44px.
 */
export function BoardOrderOverlay({
  projects,
  openCounts,
  onClose,
}: {
  /** All boards in their current effective order (pinned first). */
  projects: BoardProject[];
  /** Open-task count per project id, for the auto-sorted rows' labels. */
  openCounts: Record<string, number>;
  onClose: () => void;
}) {
  const { run, pending } = useAction();
  // Seeded once — after that the local lists are the truth for this session;
  // the server refresh that follows each write re-sends the same order.
  const [pinned, setPinned] = useState(() =>
    projects.filter((p) => p.debug_position !== null)
  );
  const [rest, setRest] = useState(() =>
    projects.filter((p) => p.debug_position === null)
  );

  function commit(nextPinned: BoardProject[], nextRest: BoardProject[]) {
    setPinned(nextPinned);
    setRest(nextRest);
    run(() =>
      setDebugBoardOrder(
        nextPinned.map((p) => p.id),
        nextRest.map((p) => p.id)
      )
    );
  }

  function pin(project: BoardProject) {
    commit(
      [...pinned, project],
      rest.filter((p) => p.id !== project.id)
    );
  }

  function unpin(project: BoardProject) {
    // Back into the auto-sorted list where the rail will place it: by open
    // count, name as tie-break — so this list previews the rail exactly.
    const next = [...rest, project].sort(
      (a, b) =>
        (openCounts[b.id] ?? 0) - (openCounts[a.id] ?? 0) ||
        a.name.localeCompare(b.name)
    );
    commit(
      pinned.filter((p) => p.id !== project.id),
      next
    );
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= pinned.length) return;
    const next = [...pinned];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next, rest);
  }

  return (
    <CreateOverlay
      open
      onClose={onClose}
      closeLabel="Done"
      title="Order the boards"
      hint="Pinned boards lead the rail in this order. The rest follow, sorted by open tasks."
    >
      <div className="space-y-5">
        <section className="space-y-1.5">
          <h3 className="text-[calc(13px*var(--text-scale,1))] font-medium text-muted">Pinned first</h3>
          {pinned.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-3 py-2.5 text-[calc(13px*var(--text-scale,1))] text-faint">
              Nothing pinned, so the rail is fully automatic. Pin a board to
              bring attention to it.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {pinned.map((p, i) => (
                <li
                  key={p.id}
                  className="flex items-center gap-2 rounded-lg border border-line bg-surface/60 px-3 py-2"
                >
                  <span className="w-4 shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] text-faint">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[calc(13px*var(--text-scale,1))] text-ink">
                    {p.name}
                  </span>
                  <span className="shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] text-muted">
                    {openCounts[p.id] ?? 0} open
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5 touch:hidden">
                    <button
                      type="button"
                      onClick={() => move(i, -1)}
                      disabled={i === 0 || pending}
                      aria-label={`Move ${p.name} up`}
                      className={ROW_ICON}
                    >
                      <ArrowUp className="size-3" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === pinned.length - 1 || pending}
                      aria-label={`Move ${p.name} down`}
                      className={ROW_ICON}
                    >
                      <ArrowDown className="size-3" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => unpin(p)}
                      disabled={pending}
                      aria-label={`Unpin ${p.name}`}
                      className={ROW_ICON}
                    >
                      <PinOff className="size-3" aria-hidden />
                    </button>
                  </div>
                  <MoreButton
                    className="-my-2 hidden touch:inline-flex"
                    label={`Actions for ${p.name}`}
                    title={p.name}
                    disabled={pending}
                    actions={[
                      {
                        label: "Move up",
                        icon: <ArrowUp />,
                        disabled: i === 0,
                        onSelect: () => move(i, -1),
                      },
                      {
                        label: "Move down",
                        icon: <ArrowDown />,
                        disabled: i === pinned.length - 1,
                        onSelect: () => move(i, 1),
                      },
                      { label: "Unpin", icon: <PinOff />, onSelect: () => unpin(p) },
                    ]}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-1.5">
          <h3 className="text-[calc(13px*var(--text-scale,1))] font-medium text-muted">
            Auto, sorted by open tasks
          </h3>
          {rest.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-3 py-2.5 text-[calc(13px*var(--text-scale,1))] text-faint">
              Every board is pinned.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {rest.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center gap-2 rounded-lg border border-line bg-surface/60 px-3 py-2"
                >
                  <span className="min-w-0 flex-1 truncate text-[calc(13px*var(--text-scale,1))] text-ink">
                    {p.name}
                  </span>
                  <span className="shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] text-muted">
                    {openCounts[p.id] ?? 0} open
                  </span>
                  <button
                    type="button"
                    onClick={() => pin(p)}
                    disabled={pending}
                    aria-label={`Pin ${p.name}`}
                    className={`shrink-0 ${ROW_ICON}`}
                  >
                    <Pin className="size-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </CreateOverlay>
  );
}
