"use client";

import { useState } from "react";
import { PostCard } from "@/components/marketing/post-card";
import { POST_LADDER, POST_STATUS_HINTS, POST_STATUS_LABELS } from "@/lib/posts";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";
import type { MarketingPost, MembersMap, PostStatus } from "@/lib/types";

/**
 * A client's post board: four columns, one per ladder rung, one-click advance
 * on each card. Four states fit across a laptop, so unlike the old ten-column
 * pipeline this needs no horizontal scroll and no drag-and-drop debate — the
 * button on the card is the only move a post can make (so there is nothing to
 * drag on touch either).
 *
 * On a phone four stacked panels is a long scroll, so below md a status
 * segmented control picks ONE column to show. It is plain client state: no
 * navigation, instant. Desktop keeps every column.
 */
export function PostBoard({
  posts,
  members,
  canWrite,
}: {
  posts: MarketingPost[];
  members: MembersMap;
  canWrite: boolean;
}) {
  const byStatus = new Map<PostStatus, MarketingPost[]>();
  for (const post of posts) {
    const list = byStatus.get(post.status) ?? [];
    list.push(post);
    byStatus.set(post.status, list);
  }

  // Open on the first rung that has something in it (a fresh client's board
  // would otherwise open on an empty column).
  const [selected, setSelected] = useState<PostStatus>(
    POST_LADDER.find((s) => byStatus.has(s)) ?? POST_LADDER[0]
  );

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <Segmented
        label="Post status"
        className="w-full md:hidden [&>button]:flex-1"
        value={selected}
        onChange={setSelected}
        options={POST_LADDER.map((status) => ({
          key: status,
          label: `${POST_STATUS_LABELS[status]} ${byStatus.get(status)?.length ?? 0}`,
          title: POST_STATUS_LABELS[status],
        }))}
      />
      {POST_LADDER.map((status) => {
        const cards = byStatus.get(status) ?? [];
        return (
          <section
            key={status}
            aria-label={POST_STATUS_LABELS[status]}
            className={cn(
              "flex flex-col rounded-lg border border-line bg-surface",
              status !== selected && "max-md:hidden"
            )}
          >
            <header className="border-b border-line px-3 py-2.5">
              <h3 className="flex items-baseline justify-between gap-2 text-[calc(13px*var(--text-scale,1))] font-semibold text-ink">
                {POST_STATUS_LABELS[status]}
                <span className="font-mono text-xs font-normal text-faint tabular-nums">
                  {cards.length}
                </span>
              </h3>
            </header>

            {cards.length === 0 ? (
              // The hint teaches the column instead of saying "empty".
              <p className="px-3 py-4 text-xs leading-relaxed text-faint">
                {POST_STATUS_HINTS[status]}
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {cards.map((post) => (
                  <li key={post.id}>
                    <PostCard
                      post={post}
                      members={members}
                      canWrite={canWrite}
                      showStatus={false}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
