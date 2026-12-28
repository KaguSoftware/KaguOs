"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { Loader2, MoreHorizontal } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getMessageRefs, loadOlderMessages } from "@/lib/actions/messages/read";
import { sendMessage, type SendImageInput } from "@/lib/actions/messages/send";
import { unblockUser } from "@/lib/actions/messages/moderation";
import { haptic } from "@/lib/native-bridge";
import {
  MessageActionSheet,
  MessageMenu,
} from "@/components/messages/message-menu";
import { useBubblePress } from "@/components/messages/use-bubble-press";
import { REMOVED_BODY } from "@/lib/messages-moderation";
import { READ_SLACK_PX, useReadMarker } from "@/lib/use-read-marker";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { Lightbox } from "@/components/ui/lightbox";
import {
  Composer,
  type Attachment,
  type ComposerHandle,
  type SendRefs,
} from "@/components/messages/composer";
import {
  ReplyRefBody,
  replySnippet,
  TaskRefBody,
  taskSearchHref,
} from "@/components/messages/message-refs";
import { useTyping } from "@/lib/use-typing";
import { RichText } from "@/components/messages/rich-text";
import { firstName as firstWord } from "@/components/messages/rich-tokens";
import {
  findTemp,
  isDelivered,
  mergePage,
  settleTemp,
  withRemovedQuotes,
} from "@/components/messages/thread-merge";
import {
  dropUnsent,
  onUnsent,
  readUnsent,
  saveUnsent,
} from "@/components/messages/unsent";
import { accentVar } from "@/lib/section-accent";

/** Your own bubbles, the unread divider — Messages' hue (DESIGN.md exception). */
const MSG_ACCENT = accentVar("messages");
import { CHAT_THUMB_TRANSFORM, PANE_FOOT_PB, chatImagePath } from "@/lib/messages-shared";
import { buttonClasses, cn } from "@/lib/utils";
import type { MembersMap, Message, MessageImage } from "@/lib/types";
import { measureImage } from "@/lib/measure-image";

/** Chat timestamps pin to Istanbul like every other domain date — the whole
 *  team is there, and two people must agree on when a thing was said. */
const TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});
const DAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "Europe/Istanbul",
});
const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
});

/** Thumb token lifetime. Retired well before this — see RESIGN_AFTER_MS. */
const SIGN_TTL_S = 60 * 60;
/** Retire a thumb URL at 50 minutes so it is never served dead. */
const RESIGN_AFTER_MS = 50 * 60 * 1000;
/** How often to sweep for thumb URLs nearing expiry. */
const RESIGN_CHECK_MS = 5 * 60 * 1000;
/** Full-size URLs are minted in the click handler, so they need seconds only. */
const FULL_TTL_S = 60;
/** How far a catch-up walks back to meet the held rows before it gives up. */
const CATCH_UP_PAGES = 10;

/** What a failed line needs besides its row: enough to send it again. */
type FailedSend = {
  files: Attachment[];
  mentions: string[];
  lostImages: boolean;
};

function firstName(members: MembersMap, id: string) {
  return (members[id]?.name ?? "Former member").split(" ")[0];
}

/**
 * "Sara is typing…" / "Sara and Ali are typing…" / "3 people are typing…".
 * Names are dropped past two because the group chat is the only place this can
 * happen and a list of first names there is longer than the line it describes.
 */
function typingLabel(members: MembersMap, ids: string[]) {
  if (ids.length === 1) return `${firstName(members, ids[0])} is typing…`;
  if (ids.length === 2)
    return `${firstName(members, ids[0])} and ${firstName(members, ids[1])} are typing…`;
  return `${ids.length} people are typing…`;
}

/** Everything about one bubble that doesn't change unless `messages` does. */
type Row = {
  m: Message;
  mine: boolean;
  newDay: boolean;
  dayLabel: string;
  newRun: boolean;
  lastInRun: boolean;
  timeLabel: string;
  seenLabel: string | null;
  senderName: string;
  senderColor: string | undefined;
};

/**
 * One live chat thread — a 1:1 when `otherId` is set, the Work-team group
 * chat when it's null.
 *
 * Realtime patches state IN PLACE (the debug board pattern), never
 * router.refresh — a chat that repaints the whole route per line would drop
 * composer focus mid-word. (The app shell used to defeat that from outside this
 * file; see chat-live-refresh.tsx.) The stream is already RLS-scoped to rows
 * this user may read; `accepts` narrows it to THIS thread, because the channel
 * hears every thread's traffic.
 *
 * Sends are optimistic (Parsa "fast" rule): the line lands in the list on
 * submit and reconciles with the server row. One that fails stays put, marked
 * "Not sent" with Retry and Discard, and is kept in storage (unsent.ts).
 */
export function MessageThread({
  initialMessages,
  initialHasOlder,
  readOnly = false,
  viewOnly = false,
  firstUnreadId = null,
  unreadCount = 0,
  meId,
  otherId,
  members,
  initialUnread,
  audience,
  readMarkers,
  blockedName = null,
}: {
  initialMessages: Message[];
  /** Older history exists behind the first page — shows the "Show older" cue. */
  initialHasOlder: boolean;
  /** Readable but not writable — the partner has left the work team. */
  readOnly?: boolean;
  /** I hold Messages without edit access: I read, but can't write. */
  viewOnly?: boolean;
  /** First line I hadn't read at open — where the "N new" divider sits. */
  firstUnreadId?: string | null;
  /** How many were unread at open, for the divider's label. */
  unreadCount?: number;
  meId: string;
  /** null = the group chat. */
  otherId: string | null;
  members: MembersMap;
  /** Whether this thread holds unread lines for me — decides the mount mark. */
  initialUnread: boolean;
  /** Group-chat audience (null for DMs) — who "seen by" is computed over. */
  audience: string[] | null;
  /** Group-chat last-read marker per user id (null for DMs). */
  readMarkers: Record<string, string> | null;
  /** Set when I've blocked this DM's partner (0089): the composer gives way. */
  blockedName?: string | null;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [hasOlder, setHasOlder] = useState(initialHasOlder);
  const [loadingOlder, setLoadingOlder] = useState(false);
  /** path → signed THUMB url + when it was minted (for pre-expiry re-signing). */
  const [thumbs, setThumbs] = useState<
    Record<string, { url: string; at: number }>
  >({});
  const [lightbox, setLightbox] = useState<{
    url: string;
    width: number | null;
    height: number | null;
  } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ComposerHandle>(null);
  // Scroll to the newest line even if the reader is scrolled up — set by MY
  // sends, which must always come into view.
  const forceScroll = useRef(false);
  // Distance from the bottom to re-establish after a page of older history is
  // prepended. Prepending grows scrollHeight, so holding scrollTop would slide
  // the reader's place; holding the distance from the BOTTOM keeps it still.
  const restoreFromBottom = useRef<number | null>(null);
  const { error: toastError, success: toastSuccess } = useToast();
  const [unblocking, setUnblocking] = useState(false);
  /**
   * Touch only. `menu` is the line whose action sheet is up (long-press, the
   * ⋯ a tap reveals beside the time, or the visually hidden ⋯ for assistive
   * tech); it keeps the id while `open` turns false so the sheet can animate
   * out with its content. `timeFor` is a line a tap has selected: its time
   * shows (on a phone there is no hover title to read it from), and so does
   * the ⋯ that opens its sheet.
   */
  const [menu, setMenu] = useState<{ id: string; open: boolean } | null>(null);
  const [timeFor, setTimeFor] = useState<string | null>(null);
  // Every message that was already here — the first page, plus any page
  // "Show older" prepends. A row outside this set that isn't mine arrived
  // live, and gets the entrance; history never does.
  const [knownIds, setKnownIds] = useState(
    () => new Set(initialMessages.map((m) => m.id))
  );

  // Server refreshes re-send props — adopt during render (no stale flash).
  const [seen, setSeen] = useState(initialMessages);
  if (seen !== initialMessages) {
    setSeen(initialMessages);
    // A refresh re-sends only the NEWEST page, so this is a merge, not a
    // replacement: older pages the reader loaded and optimistic rows the
    // snapshot hasn't caught up to must both survive. Then sort — concatenating
    // would file older history AFTER newer lines. The fresh row wins (it
    // carries read_at flips) but keeps locally-held images if it has none,
    // exactly like the realtime UPDATE handler below.
    setMessages((prev) => mergePage(prev, initialMessages, meId));
  }

  const draftKey = `kagu:draft:${otherId ?? "team"}`;
  const [failed, setFailed] = useState<Record<string, FailedSend>>({});
  const mounted = useRef(true);
  // Read by the socket handlers and by sends that outlive a render.
  const messagesRef = useRef(messages);
  const failedRef = useRef(failed);
  useEffect(() => {
    messagesRef.current = messages;
    failedRef.current = failed;
  }, [messages, failed]);

  // Bring back lines that failed before this thread was last left.
  useEffect(() => {
    const load = () => {
      // Mine only: storage belongs to the browser, and someone else may have
      // signed in on it since.
      const lines = readUnsent(draftKey).filter(
        (l) => l.message.sender_id === meId
      );
      if (lines.length === 0) return;
      setFailed((prev) => ({
        ...Object.fromEntries(
          lines.map((l) => [
            l.message.id,
            { files: [], mentions: l.mentions, lostImages: l.lostImages },
          ])
        ),
        ...prev,
      }));
      // Dated now, so an old failure sits at the end where it can be seen.
      const now = new Date().toISOString();
      setMessages((prev) => {
        const held = new Set(prev.map((m) => m.id));
        const back = lines
          .filter(
            (l) =>
              !held.has(l.message.id) &&
              // Saved after all, and only the answer was lost. Left out here,
              // the effect below clears it from storage.
              !prev.some((m) => isDelivered(l.message, m))
          )
          .map((l) => ({ ...l.message, created_at: now }));
        return back.length > 0 ? withRemovedQuotes([...prev, ...back]) : prev;
      });
    };
    load();
    return onUnsent(draftKey, load);
  }, [draftKey, meId]);

  // A failed line that has left the list was discarded, or its real row turned
  // up after all. Either way it must not come back on the next visit.
  useEffect(() => {
    for (const id of Object.keys(failed))
      if (!messages.some((m) => m.id === id)) dropUnsent(draftKey, id);
  }, [messages, failed, draftKey]);

  // A pinned reply holds its own copy of the words too.
  useEffect(() => {
    for (const m of messages)
      if (m.body === REMOVED_BODY) composerRef.current?.unpinReply(m.id);
  }, [messages]);

  const accepts = useMemo(() => {
    return (m: Message) =>
      otherId === null
        ? m.recipient_id === null
        : (m.sender_id === otherId && m.recipient_id === meId) ||
          (m.sender_id === meId && m.recipient_id === otherId);
  }, [otherId, meId]);

  /**
   * Is the newest line actually on screen? The read marker and the auto-scroll
   * policy now share ONE rule. They used to disagree: the scroll policy
   * deliberately left an incoming line alone when the reader was scrolled up,
   * while the marker told the sender it had been seen.
   */
  const nearBottom = useCallback(() => {
    const el = listRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < READ_SLACK_PX;
  }, []);

  // A mark needs real attention (tab visible + focused + newest line on screen)
  // and coalesces a burst into one round trip. See use-read-marker.ts.
  const { mark, markNow, flush: flushRead } = useReadMarker(otherId, nearBottom);
  // Held in a ref so the realtime subscription below doesn't take it as a
  // dependency and re-subscribe.
  const markRef = useRef(mark);
  useEffect(() => {
    markRef.current = mark;
  }, [mark]);

  // "Sara is typing…" — rides a private BROADCAST channel, not the DB. See
  // lib/use-typing.ts for why this is a third realtime pattern and not one of
  // the two above.
  const { typists, notifyTyping, clearTypist, resetThrottle } = useTyping({
    meId,
    otherId,
  });
  // Same reasoning as markRef: kept out of the subscription's dependencies.
  const clearTypistRef = useRef(clearTypist);
  useEffect(() => {
    clearTypistRef.current = clearTypist;
  }, [clearTypist]);

  // Opening the thread consumes its unread. Skipped when there's nothing unread:
  // marking refreshes the tree (that's how the badge drops), and doing that on
  // every quiet open would be a server round trip for nothing.
  const openedRef = useRef(false);
  useEffect(() => {
    const opening = !openedRef.current;
    openedRef.current = true;
    if (!initialUnread) return;
    // markNow, not mark: opening a thread IS reading it, and the "N new" divider
    // means we deliberately don't land at the bottom, so the near-bottom gate
    // would hold the mark exactly when there is something to clear.
    if (opening) markNow();
    // Turned unread by a later refresh: lines missed while the connection was
    // down never reach the INSERT stream, so nothing else asks for this mark.
    else mark();
  }, [initialUnread, mark, markNow]);

  /**
   * CATCHING UP. The stream never replays what was inserted while the socket
   * was down (sleep, a dropped network, the moment between render and join), so
   * the newest page is fetched on every join and on waking, and merged.
   *
   * `syncedAt` is the newest row known to have no hole behind it. A row that
   * streams in only moves it while `live`, i.e. once a catch-up has finished
   * since the last join; otherwise the first line after an outage would hide
   * the hole in front of it.
   */
  const syncedAt = useRef(initialMessages.at(-1)?.created_at ?? null);
  const live = useRef(false);
  const catchUpState = useRef<"idle" | "busy" | "again">("idle");
  const catchUp = useCallback(async () => {
    if (catchUpState.current !== "idle") {
      catchUpState.current = "again";
      return;
    }
    const pull = async () => {
      const first = await loadOlderMessages(otherId);
      if (!first.ok || !first.messages) return;
      let page = first.messages;
      let more = first.hasOlder ?? false;
      const since = syncedAt.current ? Date.parse(syncedAt.current) : null;
      const meets = () =>
        !more ||
        (since !== null &&
          page.length > 0 &&
          Date.parse(page[0]!.created_at) <= since);
      for (let i = 0; since !== null && !meets() && i < CATCH_UP_PAGES; i++) {
        const res = await loadOlderMessages(otherId, page[0]!.created_at);
        if (!res.ok || !res.messages) return;
        page = [...res.messages, ...page];
        more = res.hasOlder ?? false;
      }
      if (!mounted.current) return;
      const gap = !meets();
      const held = new Set(messagesRef.current.map((m) => m.id));
      const missed = page.filter((m) => !held.has(m.id));
      if (missed.length > 0)
        setKnownIds((prev) => new Set([...prev, ...missed.map((m) => m.id)]));
      if (gap) setHasOlder(true);
      setMessages((prev) => mergePage(prev, page, meId, gap));
      syncedAt.current = page.at(-1)?.created_at ?? syncedAt.current;
      // Asked again meanwhile = the socket rejoined, and this page may predate it.
      live.current = catchUpState.current === "busy";
      if (missed.some((m) => m.sender_id !== meId)) markRef.current();
    };
    do {
      catchUpState.current = "busy";
      try {
        await pull();
      } catch {
        // Still offline. The next join or wake asks again.
      }
      // Read through the ref's own type: TS narrows it to the value set above.
    } while ((catchUpState.current as string) === "again" && mounted.current);
    catchUpState.current = "idle";
  }, [otherId, meId]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void catchUp();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [catchUp]);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled) return;
      // Authorize the socket as this user, or the RLS stream delivers nothing.
      if (session?.access_token) {
        await supabase.realtime.setAuth(session.access_token);
      }
      if (cancelled) return;

      // Coming straight back to a thread can find its old channel still
      // leaving, and channel() would hand us that dying one. Same fix as
      // lib/use-typing.ts; the client prefixes topics with "realtime:".
      const topic = `messages-${otherId ?? "team"}`;
      for (const existing of supabase.getChannels()) {
        if (existing.topic === `realtime:${topic}`)
          await supabase.removeChannel(existing);
      }
      if (cancelled) return;

      channel = supabase
        .channel(topic)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages" },
          (payload) => {
            const row = payload.new as Message;
            if (!accepts(row)) return;
            if (live.current) syncedAt.current = row.created_at;
            setMessages((prev) => {
              if (prev.some((m) => m.id === row.id)) return prev;
              // My own line can stream in BEFORE sendMessage resolves — swap
              // it into the matching optimistic temp instead of appending, or
              // the message doubles for a beat until the action reconciles.
              // The temp's hydrated ref cards ride along: the stream payload
              // carries only the bare ids.
              if (row.sender_id === meId) {
                const temp = findTemp(
                  prev,
                  row,
                  (id) => id in failedRef.current
                );
                if (temp)
                  return prev.map((m) => (m === temp ? settleTemp(m, row) : m));
              }
              return [...prev, row];
            });
            // The stream payload has ids, not cards — one action call turns
            // them into the quote/task previews. `?? res` in the setter keeps
            // any hydration that got there first (the temp swap, the send's
            // own return), so this can never clobber, only fill in.
            if (row.reply_to_id || row.task_id) {
              void getMessageRefs(row.reply_to_id, row.task_id).then((res) => {
                if (!res.ok) return;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === row.id
                      ? {
                          ...m,
                          reply_to: m.reply_to ?? res.reply,
                          task: m.task ?? res.task,
                        }
                      : m
                  )
                );
              });
            }
            // Requests a mark; the helper decides whether the reader is actually
            // present, and coalesces a burst of lines into one round trip.
            if (row.sender_id !== meId) {
              markRef.current();
              // They've evidently stopped — leaving "typing…" under the message
              // they just sent reads as broken.
              clearTypistRef.current(row.sender_id);
            }
          }
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "messages" },
          (payload) => {
            const row = payload.new as Message;
            if (!accepts(row)) return;
            // An admin removal (0089) rewrites the body and deletes the
            // images; the stream says nothing about the images, so the marker
            // body is the cue to drop them along with the task card.
            const removed = row.body === REMOVED_BODY;
            setMessages((prev) =>
              withRemovedQuotes(
                prev.map((m) =>
                  m.id === row.id
                    ? {
                        ...row,
                        images: removed ? [] : m.images,
                        reply_to: m.reply_to,
                        task: removed ? null : m.task,
                      }
                    : m
                ),
                removed ? row.id : undefined
              )
            );
            // The original may sit behind the loaded pages, where the effect
            // that watches the list can't see it.
            if (removed) composerRef.current?.unpinReply(row.id);
          }
        )
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "message_images" },
          (payload) => {
            // A message's images can land a beat after the message row
            // itself — patch them into whichever bubble is already showing.
            const img = payload.new as MessageImage;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === img.message_id
                  ? {
                      ...m,
                      images: [
                        // A real row SUPERSEDES this send's local blob previews.
                        // Appending alongside them showed your own image twice —
                        // and the blob copy was revoked a moment later, so one of
                        // the two turned into a broken thumbnail.
                        ...(m.images ?? []).filter(
                          (i) =>
                            i.id !== img.id && !i.file_path.startsWith("blob:")
                        ),
                        img,
                      ],
                    }
                  : m
              )
            );
          }
        )
        // Fires again on every rejoin, not just the first join.
        .subscribe((status) => {
          if (cancelled) return;
          live.current = false;
          if (status === "SUBSCRIBED") void catchUp();
        });
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [otherId, meId, accepts, catchUp]);

  // The pane shrinks when the phone keyboard opens (messages/layout.tsx sizes it
  // with --kb), and so does this scroller when the composer grows a line or the
  // typing row appears. A shrinking scroller keeps its scrollTop, so the newest
  // lines slid out of view under the composer. If the reader was at the bottom
  // before the shrink (measured against the OLD height), keep them there.
  // Instant, like the pane's own change: a smooth scroll would trail it.
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let last = el.clientHeight;
    const ro = new ResizeObserver(() => {
      const height = el.clientHeight;
      if (height < last && el.scrollHeight - el.scrollTop - last < READ_SLACK_PX) {
        el.scrollTop = el.scrollHeight;
      }
      last = height;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Long-press a bubble for its menu, tap it for its time (touch only; see
  // use-bubble-press.ts). Stable callbacks: the hook reads them through a ref.
  const openMenu = useCallback((id: string) => setMenu({ id, open: true }), []);
  const toggleTime = useCallback(
    (id: string) => setTimeFor((cur) => (cur === id ? null : id)),
    []
  );
  useBubblePress(listRef, { onLongPress: openMenu, onTap: toggleTime });

  // Put the reader back where they were after older history is prepended.
  // Runs BEFORE the scroll effect below (layout effects go first), so that one
  // then measures the restored position and correctly decides not to scroll.
  useLayoutEffect(() => {
    const el = listRef.current;
    const fromBottom = restoreFromBottom.current;
    if (!el || fromBottom === null) return;
    restoreFromBottom.current = null;
    el.scrollTop = el.scrollHeight - fromBottom;
  }, [messages]);

  /**
   * Jump-to-original: clicking a reply's quote card scrolls the quoted line
   * into view and flashes it, so the eye lands on the right bubble.
   * `pendingJump` carries the target across the async gap when the original
   * sits behind the loaded pages and has to be fetched first — the messages
   * scroll effect consumes it after the commit. `flashId` drives a short
   * ring on the target bubble; one message at a time.
   */
  const pendingJump = useRef<string | null>(null);
  const jumpBusy = useRef(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  useEffect(() => {
    if (!flashId) return;
    const t = window.setTimeout(() => setFlashId(null), 1600);
    return () => window.clearTimeout(t);
  }, [flashId]);

  async function jumpToMessage(targetId: string) {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const el = listRef.current?.querySelector(
      `[data-mid="${CSS.escape(targetId)}"]`
    );
    if (el) {
      el.scrollIntoView({
        behavior: calm ? "instant" : "smooth",
        block: "center",
      });
      setFlashId(targetId);
      return;
    }
    // Behind the loaded pages — walk history back until the target is in
    // hand, then let the scroll effect land on it. Bounded, so a click can't
    // silently pull a year of chat; past the bound it simply stops where it
    // got to, which is still closer to the original than where you were.
    if (jumpBusy.current || !hasOlder) return;
    jumpBusy.current = true;
    setLoadingOlder(true);
    try {
      let pages: Message[] = [];
      let cursor = messages.find((m) => !m.id.startsWith("temp-"))?.created_at;
      // Annotated: the `!hasOlder` guard above narrows the state to `true`,
      // and this variable must be allowed to become false again.
      let more: boolean = hasOlder;
      let found = false;
      for (let i = 0; more && cursor && i < 20; i++) {
        const res = await loadOlderMessages(otherId, cursor);
        if (!res.ok || !res.messages) break;
        pages = [...res.messages, ...pages];
        more = res.hasOlder ?? false;
        if (res.messages.some((m) => m.id === targetId)) {
          found = true;
          break;
        }
        cursor = res.messages[0]?.created_at;
      }
      if (pages.length === 0) return;
      setHasOlder(more);
      pendingJump.current = found ? targetId : null;
      setMessages((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        return [...pages.filter((m) => !ids.has(m.id)), ...prev];
      });
    } catch {
      // A failed walk leaves the thread exactly as it was — not worth a toast.
    } finally {
      jumpBusy.current = false;
      setLoadingOlder(false);
    }
  }

  // Frozen at mount — state, not a ref, because the render reads it. The divider
  // has to survive the mark-as-read that follows immediately after open, and
  // every server refresh after that; otherwise the one thing telling you where
  // you left off vanishes as you look at it. Never updated after mount, so the
  // initialiser is the whole story.
  const [unreadAnchorId, setUnreadAnchorId] = useState(firstUnreadId);
  const [unreadAtOpen] = useState(unreadCount);
  const unreadRef = useRef<HTMLDivElement>(null);

  /**
   * Retire the divider once the reader has actually caught up.
   *
   * It is frozen against server refreshes on purpose, but it must not become a
   * lie: a line reading "1 new message" above a message you have just read and
   * scrolled past is stale furniture. With a single unread the open scroll
   * already lands at the bottom, so it clears immediately — which is right,
   * because a divider earns its place at fourteen unread, not at one.
   */
  const retireDivider = useCallback(() => {
    if (unreadAnchorId && nearBottom()) setUnreadAnchorId(null);
  }, [unreadAnchorId, nearBottom]);

  // Keep the right thing in view. On first paint that's the "N new" divider if
  // there is one, and the newest line otherwise. After that: an INCOMING line
  // only follows when the reader is already near the bottom — yanking someone out
  // of the history they scrolled up to read is worse than letting the new line
  // wait. My own sends always come into view.
  const firstScroll = useRef(true);
  useEffect(() => {
    // A JS scroll behavior is out of reach of the global reduced-motion CSS kill
    // switch, so it has to ask for itself.
    const calm =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // A quote-card jump whose target had to be FETCHED lands here, once the
    // older pages are committed and the target's node exists. Handled before
    // every other scroll rule, or the near-bottom branch below would yank the
    // reader straight back down to the newest line.
    if (pendingJump.current) {
      const id = pendingJump.current;
      pendingJump.current = null;
      listRef.current
        ?.querySelector(`[data-mid="${CSS.escape(id)}"]`)
        ?.scrollIntoView({ behavior: "instant", block: "center" });
      setFlashId(id);
      return;
    }

    if (firstScroll.current) {
      firstScroll.current = false;
      forceScroll.current = false;
      if (unreadRef.current) {
        unreadRef.current.scrollIntoView({ behavior: "instant", block: "center" });
        // Checked here as well as on scroll: a thread short enough not to
        // overflow fires no scroll event at all, and its divider would stick.
        retireDivider();
        return;
      }
      endRef.current?.scrollIntoView({ behavior: "instant", block: "end" });
      return;
    }

    if (forceScroll.current || nearBottom()) {
      endRef.current?.scrollIntoView({
        behavior: calm ? "instant" : "smooth",
        block: "end",
      });
    }
    forceScroll.current = false;
  }, [messages, nearBottom, retireDivider]);

  /**
   * Thumbnails only. The full-size URL is signed AT CLICK in `openLightbox`,
   * which is the house rule (`ui/signed-file-link.tsx`) and also deletes one
   * request per image from thread open — a full-size URL is useless unless
   * someone actually opens the lightbox.
   *
   * Two things this has to get right, both of which it used to get wrong:
   *
   *  - **Key on CONTENT, not identity.** `imagePaths` is a fresh array on every
   *    `messages` change, and the effect used to depend on the array itself, so
   *    every arriving message cancelled the in-flight wave and started over.
   *    A wave costs ~850ms, so a thread receiving lines faster than that never
   *    resolved a single thumbnail — permanent grey Skeletons. Same fix as
   *    `debug/task-images.tsx`: depend on the joined string.
   *  - **Don't cancel a wave just because a new path appeared.** In-flight paths
   *    are tracked in a ref and excluded from the next batch, so a new image
   *    EXTENDS the work instead of restarting it. Only unmount abandons results.
   */
  const inFlight = useRef<Set<string>>(new Set());
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Failed lines keep their previews for a retry; that ends here.
      for (const f of Object.values(failedRef.current))
        for (const a of f.files) URL.revokeObjectURL(a.previewUrl);
    };
  }, []);

  const imagePaths = useMemo(() => {
    const paths = new Set<string>();
    for (const m of messages) {
      for (const img of m.images ?? []) {
        // Unsent attachments render straight from their local object URL.
        if (!img.file_path.startsWith("blob:")) paths.add(img.file_path);
      }
    }
    return [...paths].filter((p) => !(p in thumbs));
  }, [messages, thumbs]);
  const pathKey = imagePaths.join("|");

  useEffect(() => {
    if (!pathKey) return;
    // The in-flight set is read HERE, not in the memo above — a ref may not be
    // read during render. Filtering here is what makes a newly arrived image
    // extend the work instead of re-requesting whatever is already on the wire.
    const paths = pathKey.split("|").filter((p) => !inFlight.current.has(p));
    if (paths.length === 0) return;
    for (const p of paths) inFlight.current.add(p);
    const supabase = createClient();
    void (async () => {
      const signed = await Promise.all(
        paths.map((p) =>
          supabase.storage
            .from("chat-images")
            .createSignedUrl(p, SIGN_TTL_S, { transform: CHAT_THUMB_TRANSFORM })
            .then((r) => [p, r.data?.signedUrl ?? ""] as const)
        )
      );
      for (const p of paths) inFlight.current.delete(p);
      if (!mounted.current) return;
      const at = Date.now();
      setThumbs((prev) => {
        const next = { ...prev };
        for (const [p, url] of signed) if (url) next[p] = { url, at };
        return next;
      });
    })();
  }, [pathKey]);

  // A signing token dies an hour after it is minted, and these live in client
  // state. A tab left open past that rendered broken images with no recovery
  // path, so entries are retired before they can expire — dropping one makes it
  // eligible for `imagePaths` again and the effect above re-signs it.
  useEffect(() => {
    const id = setInterval(() => {
      const cutoff = Date.now() - RESIGN_AFTER_MS;
      setThumbs((prev) => {
        const live = Object.entries(prev).filter(([, v]) => v.at >= cutoff);
        return live.length === Object.keys(prev).length
          ? prev
          : Object.fromEntries(live);
      });
    }, RESIGN_CHECK_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

  /** The thumbnail to render — empty string until its token has been minted. */
  function thumbUrl(img: MessageImage) {
    if (img.file_path.startsWith("blob:")) return img.file_path;
    return thumbs[img.file_path]?.url ?? "";
  }

  /**
   * Full-size URLs are signed HERE, in the click — the house rule from
   * `ui/signed-file-link.tsx`. A URL minted during render outlives its own token
   * in a tab left open, and the click then lands on an expired JWT, which reads
   * to the user as "the image is broken".
   */
  async function openLightbox(img: MessageImage) {
    if (img.file_path.startsWith("blob:")) {
      setLightbox({ url: img.file_path, width: img.width, height: img.height });
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase.storage
      .from("chat-images")
      .createSignedUrl(img.file_path, FULL_TTL_S);
    if (error || !data?.signedUrl) {
      toastError("Couldn't open that image. Please try again.");
      return;
    }
    setLightbox({ url: data.signedUrl, width: img.width, height: img.height });
  }

  /**
   * Per-bubble derived values, computed ONCE per message-list change.
   *
   * This all used to happen inline in the render body: several `new Date()` and
   * `Intl` format calls per row, redone from scratch on every render — including
   * renders that had nothing to do with the messages (opening the lightbox, a
   * thumbnail URL arriving).
   */
  // Blocking someone refreshes the page, but the adopt-during-render merge above
  // never DROPS a row it already holds — so their lines are filtered out here
  // until the thread remounts (and RLS stops sending them at all).
  const shown = useMemo(
    () =>
      blockedName && otherId
        ? messages.filter((m) => m.sender_id !== otherId)
        : messages,
    [messages, blockedName, otherId]
  );
  const rows = useMemo<Row[]>(() => {
    const dayKeys = shown.map((m) =>
      DAY_KEY.format(new Date(m.created_at))
    );
    return shown.map((m, i) => {
      const prevMsg = shown[i - 1];
      const nextMsg = shown[i + 1];
      const mine = m.sender_id === meId;
      const newDay = !prevMsg || dayKeys[i - 1] !== dayKeys[i];
      const nextIsNewDay = !nextMsg || dayKeys[i + 1] !== dayKeys[i];
      // First line of a run of one person's messages.
      const newRun = newDay || !prevMsg || prevMsg.sender_id !== m.sender_id;
      // The LAST line of a run is where a read receipt renders — once per
      // burst, not once per bubble.
      const lastInRun =
        nextIsNewDay || !nextMsg || nextMsg.sender_id !== m.sender_id;

      let seenLabel: string | null = null;
      if (mine && otherId !== null) {
        // Only on the last line of a run, and never "Sent" — every bubble
        // carrying a permanent status suffix was noise, and "Sent" restated
        // what the bubble's existence already says.
        if (lastInRun && m.read_at)
          seenLabel = `Seen ${TIME.format(new Date(m.read_at))}`;
      } else if (mine && otherId === null && lastInRun && audience && readMarkers) {
        const others = audience.filter((id) => id !== meId);
        const seenBy = others.filter(
          (id) => readMarkers[id] && readMarkers[id] > m.created_at
        );
        seenLabel =
          seenBy.length === 0
            ? null
            : seenBy.length === others.length
              ? "Seen by everyone"
              : `Seen by ${seenBy.map((id) => firstName(members, id)).join(", ")}`;
      }

      return {
        m,
        mine,
        newDay,
        dayLabel: DAY.format(new Date(m.created_at)),
        newRun,
        lastInRun,
        timeLabel: TIME.format(new Date(m.created_at)),
        seenLabel,
        senderName: members[m.sender_id]?.name ?? "Former member",
        senderColor: members[m.sender_id]?.color,
      };
    });
  }, [shown, meId, otherId, members, audience, readMarkers]);

  // Which `@word` tokens are real people, for highlighting. Built from the whole
  // members map rather than the audience, so a name still reads as a mention
  // after someone leaves the team.
  const mentionNames = useMemo(
    () =>
      new Set(Object.values(members).map((m) => firstWord(m.name))),
    [members]
  );
  const myFirstName = useMemo(
    () => members[meId]?.name.split(" ")[0]?.toLowerCase(),
    [members, meId]
  );

  /**
   * Who the @ menu can offer. The group chat's audience minus me; undefined in a
   * DM, which turns the `@` key back into ordinary text.
   */
  const mentionable = useMemo(() => {
    if (otherId !== null || !audience) return undefined;
    return audience
      .filter((id) => id !== meId && members[id])
      .map((id) => ({ id, name: members[id]!.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [otherId, audience, members, meId]);

  // The auto-load sentinel (see the observer below loadOlder), and whether it
  // has been paused by a failed load.
  const olderRef = useRef<HTMLDivElement>(null);
  const autoOlderPaused = useRef(false);

  // Walk backwards through history one page at a time. The cursor is the oldest
  // REAL row we hold — a temp row carries a client clock and would be a false
  // floor.
  async function loadOlder() {
    if (loadingOlder || !hasOlder) return;
    const oldest = messages.find((m) => !m.id.startsWith("temp-"));
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const result = await loadOlderMessages(otherId, oldest.created_at);
      if (!result.ok || !result.messages) {
        autoOlderPaused.current = true;
        toastError(result.message);
        return;
      }
      const older = result.messages;
      setHasOlder(result.hasOlder ?? false);
      // Decided out here, not in the updater: if nothing new arrived the list
      // identity won't change, the layout effect won't run, and a pending
      // restore would fire on some LATER change and jerk the reader.
      const held = new Set(messages.map((m) => m.id));
      if (older.every((m) => held.has(m.id))) return;
      setKnownIds((prev) => new Set([...prev, ...older.map((m) => m.id)]));
      // Measured now, not before the request: people keep scrolling while the
      // page loads, and any line arriving meanwhile would have used it up.
      const el = listRef.current;
      if (el) restoreFromBottom.current = el.scrollHeight - el.scrollTop;
      setMessages((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        return [...older.filter((m) => !ids.has(m.id)), ...prev];
      });
    } catch (e) {
      autoOlderPaused.current = true;
      toastError(
        e instanceof Error ? e.message : "Could not load older messages."
      );
    } finally {
      setLoadingOlder(false);
    }
  }

  /**
   * Older history loads by itself as the reader scrolls up towards it, the way
   * every chat app behaves; the "Show older messages" button stays as the
   * fallback (and the keyboard path). The sentinel is that button's row at the
   * top of the list, watched with a generous margin so the next page is usually
   * in before the reader reaches the top. `loadOlder` already holds the
   * reader's place (restoreFromBottom), so nothing jumps.
   *
   * The observer is rebuilt whenever a load finishes: an observer only reports
   * CHANGES, so a page too short to push the sentinel out of view would
   * otherwise never ask for the next one. After a failure it stops asking
   * (one toast, not a loop) until the button is pressed.
   */
  const loadOlderRef = useRef(loadOlder);
  useEffect(() => {
    loadOlderRef.current = loadOlder;
  });
  useEffect(() => {
    const root = listRef.current;
    const sentinel = olderRef.current;
    if (!root || !sentinel || !hasOlder || loadingOlder) return;
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        // Not before the first scroll has put the reader at the bottom (or
        // the unread divider): on the opening frame the top is briefly in view.
        if (firstScroll.current || autoOlderPaused.current) return;
        if (entries.some((e) => e.isIntersecting)) void loadOlderRef.current();
      },
      { root, rootMargin: "600px 0px 0px 0px" }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [hasOlder, loadingOlder]);

  /**
   * One click on a bubble's reply control: pin the message above the composer
   * as a live reference. The message row carries `reply_to_id` (0049), so the
   * sent bubble shows a QUOTE CARD of the original — clickable, jumps back to
   * the quoted line — instead of the old pasted `> Name: …` body text.
   */
  function startReply(r: Row) {
    composerRef.current?.reply({
      id: r.m.id,
      sender_id: r.m.sender_id,
      body: r.m.body,
      has_image: (r.m.images?.length ?? 0) > 0,
      senderName: firstName(members, r.m.sender_id),
    });
  }

  // No `sending` gate: sends PIPELINE. Each line gets its own temp row and its
  // own reconcile, so a quick second message never waits on the first one's
  // round-trip — the composer clears and you keep typing.
  function handleSend(
    clean: string,
    pending: Attachment[],
    mentions: string[] = [],
    refs: SendRefs = { replyTo: null, task: null }
  ) {
    if (!clean && pending.length === 0 && !refs.task) return;
    // The line is gone from the composer, so this burst of typing is over. Clear
    // the throttle rather than announcing a stop — the next keystroke then
    // re-announces immediately instead of waiting out the window.
    resetThrottle();
    const tempId = `temp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const temp: Message = {
      id: tempId,
      sender_id: meId,
      recipient_id: otherId,
      body: clean,
      read_at: null,
      created_at: now,
      reply_to_id: refs.replyTo?.id ?? null,
      task_id: refs.task?.id ?? null,
      // The optimistic bubble renders the SAME cards the real row will — the
      // composer's pins already hold everything the previews need.
      reply_to: refs.replyTo,
      task: refs.task,
      images: pending.map((a, i) => ({
        id: `${tempId}-img-${i}`,
        message_id: tempId,
        file_path: a.previewUrl,
        width: a.width,
        height: a.height,
        created_at: now,
      })),
    };
    forceScroll.current = true;
    setMessages((prev) => [...prev, temp]);
    void deliver(temp, pending, mentions);
  }

  function retry(id: string) {
    const send = failed[id];
    const line = messages.find((m) => m.id === id);
    if (!send || !line) return;
    dropUnsent(draftKey, id);
    setFailed((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => key !== id))
    );
    const again = { ...line, created_at: new Date().toISOString() };
    forceScroll.current = true;
    setMessages((prev) => [...prev.filter((m) => m.id !== id), again]);
    void deliver(again, send.files, send.mentions);
  }

  function discard(id: string) {
    for (const a of failed[id]?.files ?? []) URL.revokeObjectURL(a.previewUrl);
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }

  /** Upload, send, and settle the optimistic line `temp` either way. */
  async function deliver(
    temp: Message,
    pending: Attachment[],
    mentions: string[]
  ) {
    const tempId = temp.id;
    const clean = temp.body;

    // The line stays where it is with Retry beside it. Putting the words back
    // in the composer lost them whenever something else was typed there, or
    // the thread had been left.
    const fail = (message: string) => {
      // Its real row already streamed in: it was sent, only the answer got lost.
      if (!messagesRef.current.some((m) => m.id === tempId)) return;
      haptic("error");
      // The thread was left, so no retry can use these previews.
      if (!mounted.current)
        for (const a of pending) URL.revokeObjectURL(a.previewUrl);
      setFailed((prev) => ({
        ...prev,
        [tempId]: { files: pending, mentions, lostImages: false },
      }));
      if (clean || temp.task_id)
        saveUnsent(draftKey, {
          message: { ...temp, images: undefined },
          mentions,
          lostImages: pending.length > 0,
        });
      toastError(message);
    };

    try {
      const supabase = createClient();
      // Four attachments used to upload one after another before the message was
      // sent at all, so a 4-image send waited on four serial round trips.
      const uploaded: SendImageInput[] = await Promise.all(
        pending.map(async (a) => {
          // Key from the MIME TYPE, not the filename — see chatImagePath.
          const path = chatImagePath(meId, crypto.randomUUID(), a.file.type);
          const { error } = await supabase.storage
            .from("chat-images")
            .upload(path, a.file, {
              // Explicit rather than inferred from the multipart Blob.
              contentType: a.file.type,
              upsert: false,
            });
          if (error) throw new Error(error.message);
          // Sent before the composer had finished measuring it.
          const size = a.width ? a : await measureImage(a.file);
          return {
            path,
            width: size?.width ?? null,
            height: size?.height ?? null,
          };
        })
      );
      const result = await sendMessage(otherId, clean, uploaded, mentions, {
        replyToId: temp.reply_to_id,
        taskId: temp.task_id,
      });
      if (!result.ok) return fail(result.message);
      // A tap, not a toast: the bubble landing in the list IS the
      // confirmation, and a toast per chat line would bury every other one.
      haptic("success");
      if (result.warning) toastError(result.warning);
      const row = result.row;
      // No row on an ok result shouldn't happen, but leaving the temp on screen
      // forever if it did would be a silent stuck bubble — drop it and let the
      // realtime INSERT or the next refresh supply the real one.
      if (!row) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        return;
      }
      // Reconcile: the realtime INSERT may have landed (and swapped) first.
      setMessages((prev) =>
        prev.some((m) => m.id === row.id)
          ? prev
              .filter((m) => m.id !== tempId)
              // The swapped-in row is still holding this send's blob previews
              // (they were kept to avoid a flash); the returned row carries the
              // real image rows, and those blob URLs are about to be revoked.
              .map((m) =>
                m.id === row.id && row.images ? { ...m, images: row.images } : m
              )
          : prev.map((m) => (m.id === tempId ? row : m))
      );
      // Only now: a failed line still shows these, and a retry needs them.
      for (const a of pending) URL.revokeObjectURL(a.previewUrl);
    } catch (e) {
      fail(
        e instanceof Error ? e.message : "Something went wrong. Please try again."
      );
    }
  }

  // The line the touch action sheet is pointed at. Gone (a removed or blocked
  // line, or the thread changed underneath) = no sheet.
  const menuRow = menu ? rows.find((r) => r.m.id === menu.id) ?? null : null;
  const canReply = !readOnly && !blockedName && !viewOnly;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={listRef}
        // Scrolling back down to the newest line is what makes a held read mark
        // true, so every scroll gives the marker a chance to flush. `flushRead`
        // is a no-op when nothing is pending.
        onScroll={() => {
          flushRead();
          retireDivider();
        }}
        // role="log" makes arriving lines announce themselves — the transcript
        // used to be an inert stack of divs, so a screen-reader user was never
        // told a message had come in. `additions` keeps it to new bubbles rather
        // than re-reading the history on every patch.
        role="log"
        aria-relevant="additions"
        aria-label="Conversation"
        // Overflow containers aren't focusable in Safari, so the history was
        // unreachable by keyboard entirely.
        tabIndex={0}
        // relative is load-bearing: it makes this scroller the containing block
        // for every sr-only span inside it (those are position:absolute).
        // Without it they are placed against the PAGE, and each one below the
        // fold stretched the document — the page itself scrolled with history.
        className="relative min-h-0 flex-1 space-y-1 overflow-y-auto py-4 pe-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-dim"
      >
        {hasOlder && (
          <div ref={olderRef} className="flex justify-center pb-2">
            <button
              type="button"
              onClick={() => {
                autoOlderPaused.current = false;
                void loadOlder();
              }}
              disabled={loadingOlder}
              className={buttonClasses("ghost", "sm")}
            >
              {loadingOlder ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  Loading older
                </>
              ) : (
                "Show older messages"
              )}
            </button>
          </div>
        )}
        {messages.length === 0 && (
          <div className="py-16 text-center">
            <p className="text-[calc(28px*var(--text-scale,1))] leading-none font-semibold uppercase tracking-[-0.04em] text-ink">
              Say hi.
            </p>
            <p className="mt-2 text-sm text-faint">
              {otherId === null
                ? "Nothing yet. Say something to the team."
                : "Nothing here yet."}
            </p>
          </div>
        )}
        {rows.map((r) => {
          // Only what arrives while you're looking animates: your own send (as
          // its optimistic temp row — the real-id swap doesn't replay it) and
          // anyone else's new line. History and "Show older" pages never do.
          const arriving =
            r.m.id.startsWith("temp-") || (!r.mine && !knownIds.has(r.m.id));
          // Group chat, theirs: an avatar on the LAST line of a run (where the
          // bubble's tail points at it), a same-width spacer on the rest so the
          // run's bubbles stay flush.
          const avatarSlot = otherId === null && !r.mine;
          // The per-line menu. Reply is left out of a read-only or blocked
          // thread — a reply cue above a closed composer would be an
          // invitation to nowhere — and a temp row (no real id yet) or a
          // removed line gets no menu at all.
          const removed = r.m.body === REMOVED_BODY;
          const unsent = failed[r.m.id];
          const showMenu =
            !removed &&
            !r.m.id.startsWith("temp-") &&
            (canReply || !r.mine || Boolean(r.m.body));
          return (
            // data-mid is the jump anchor a reply's quote card scrolls to.
            <div key={r.m.id} data-mid={r.m.id}>
              {r.m.id === unreadAnchorId && (
                <div
                  ref={unreadRef}
                  className="flex items-center gap-3 py-3"
                  // Announced, because for a screen-reader user this is the only
                  // thing that says where the new material starts.
                  role="separator"
                >
                  <div className="h-px flex-1 opacity-50" style={{ backgroundColor: MSG_ACCENT }} aria-hidden />
                  <span className="whitespace-nowrap text-xs font-medium" style={{ color: MSG_ACCENT }}>
                    {unreadAtOpen === 1
                      ? "1 new message"
                      : `${unreadAtOpen} new messages`}
                  </span>
                  <div className="h-px flex-1 opacity-50" style={{ backgroundColor: MSG_ACCENT }} aria-hidden />
                </div>
              )}
              {r.newDay && (
                // Not aria-hidden: hiding it removed every date boundary from
                // the transcript, so a whole history read as one flat run.
                <div className="flex justify-center py-4">
                  <span className="rounded-full bg-raised px-3 py-1 font-mono text-xs text-muted">
                    {r.dayLabel}
                  </span>
                </div>
              )}
              <div
                className={cn(
                  "flex flex-col",
                  r.mine ? "items-end" : "items-start",
                  r.newRun && !r.newDay && "mt-3",
                  arriving &&
                    (r.mine ? "origin-bottom-right" : "origin-bottom-left"),
                  arriving && "motion-safe:animate-[msg-in_420ms_var(--ease-mac)_both]"
                )}
              >
                {r.newRun && otherId === null && !r.mine && (
                  <span
                    className="pb-1 ps-10 text-xs font-medium"
                    style={{ color: r.senderColor }}
                  >
                    {r.senderName}
                  </span>
                )}
                {/* The bubble plus its reply control share a hover group, so the
                    control lives beside the bubble (on its open side) and only
                    surfaces when the pointer is already there. `w-full` keeps
                    the bubble's 88% measured against the pane. */}
                <div
                  className={cn(
                    "group flex w-full items-end gap-1.5",
                    r.mine && "flex-row-reverse"
                  )}
                >
                  {avatarSlot &&
                    (r.lastInRun ? (
                      <span
                        aria-hidden
                        className="mb-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-[calc(12px*var(--text-scale,1))] font-semibold text-bg"
                        style={{ backgroundColor: r.senderColor ?? "var(--line-strong)" }}
                      >
                        {r.senderName.slice(0, 1).toUpperCase()}
                      </span>
                    ) : (
                      <span aria-hidden className="w-7 shrink-0" />
                    ))}
                  <div
                    title={r.timeLabel}
                    // Long-press target (touch): opens this line's action sheet.
                    // See use-bubble-press.ts.
                    data-press={showMenu ? r.m.id : undefined}
                    style={r.mine ? { backgroundColor: MSG_ACCENT } : undefined}
                    className={cn(
                      // 34rem caps the measure at roughly the 70ch prose limit
                      // on a wide screen; the percentage governs a phone.
                      "flex max-w-[min(88%,34rem)] flex-col gap-1.5 rounded-2xl px-3.5 py-2",
                      // Touch: a held bubble opens its menu, so the text can't
                      // also start a selection or the iOS callout under the
                      // same finger. Copy text in the sheet replaces both.
                      // Desktop keeps the text selectable.
                      "touch:chrome",
                      // Yours are filled with the Messages hue, theirs raised —
                      // fill carries mine-vs-theirs now, and the tail corner
                      // only on the last line of a run says where a burst ends.
                      r.mine
                        ? cn("text-primary-ink", r.lastInRun && "rounded-ee-md")
                        : cn("bg-raised text-ink", r.lastInRun && "rounded-es-md"),
                      // The jump target's flash: a ring that appears instantly
                      // and fades out via the transition when flashId clears.
                      // The same transition eases the slight squeeze a bubble
                      // gets while a finger holds it (data-pressing).
                      "transition-[box-shadow,scale] duration-500 ease-mac data-[pressing]:scale-[0.97]",
                      flashId === r.m.id && "ring-2 ring-primary-dim/60 ring-offset-2 ring-offset-bg"
                    )}
                  >
                    {/* In a DM the sender is conveyed by ALIGNMENT only, which
                        does not exist for a screen reader. Named here,
                        invisibly. */}
                    {otherId !== null && r.newRun && (
                      <span className="sr-only">
                        {r.mine ? "You" : r.senderName}:
                      </span>
                    )}
                    {/* The quoted original, as a live card — click jumps back to
                        the quoted line and flashes it. */}
                    {r.m.reply_to && (
                      <button
                        type="button"
                        onClick={() => void jumpToMessage(r.m.reply_to!.id)}
                        aria-label={`Go to the quoted message from ${firstName(members, r.m.reply_to.sender_id)}`}
                        // A tint, as it always was on desktop (the leading
                        // stripe went: a banned pattern). On a phone a full
                        // hairline joins it, the same vocabulary as the task
                        // card below, so the quote still reads as its own
                        // object on the raised fill at arm's length.
                        className={cn(
                          "pressable block w-full rounded-lg px-2 py-1.5 transition-colors duration-150 max-md:border",
                          r.mine
                            ? "bg-black/10 hover:bg-black/15 max-md:border-black/15 touch:active:bg-black/20"
                            : "bg-line-strong/20 hover:bg-line-strong/35 max-md:border-line touch:active:bg-line-strong/45"
                        )}
                      >
                        <ReplyRefBody
                          name={firstName(members, r.m.reply_to.sender_id)}
                          nameColor={
                            otherId === null
                              ? members[r.m.reply_to.sender_id]?.color
                              : undefined
                          }
                          snippet={replySnippet(r.m.reply_to)}
                          hasImage={r.m.reply_to.has_image}
                          onAccent={r.mine}
                        />
                      </button>
                    )}
                    {/* The shared task, as a card that opens the board searched
                        down to it. A ref that didn't hydrate (no debug access)
                        degrades to a plain marker rather than a dead link. */}
                    {r.m.task ? (
                      <Link
                        href={taskSearchHref(r.m.task)}
                        className={cn(
                          "pressable block rounded-lg border px-2.5 py-1.5 transition-colors duration-150",
                          r.mine
                            ? "border-black/15 bg-black/5 hover:border-black/30 active:bg-black/10"
                            : "border-line bg-line-strong/15 hover:border-line-strong active:bg-line-strong/30"
                        )}
                      >
                        <TaskRefBody task={r.m.task} />
                        <LinkPending />
                      </Link>
                    ) : r.m.task_id ? (
                      <span
                        className={cn(
                          "block rounded-lg border px-2.5 py-1.5 text-xs",
                          r.mine ? "border-black/15 opacity-75" : "border-line text-faint"
                        )}
                      >
                        A task from the debug board
                      </span>
                    ) : null}
                    {r.m.body === REMOVED_BODY ? (
                      <p className="text-[calc(14px*var(--text-scale,1))] italic leading-relaxed opacity-70">
                        {REMOVED_BODY}
                      </p>
                    ) : r.m.body && (
                      <p
                        dir="auto"
                        // plaintext: each line picks its own direction, so an
                        // English line under a Persian one still reads right.
                        className="whitespace-pre-wrap wrap-break-word [unicode-bidi:plaintext] text-[calc(15px*var(--text-scale,1))] leading-relaxed"
                      >
                        <RichText
                          body={r.m.body}
                          mentionNames={mentionNames}
                          myName={myFirstName}
                          tone={r.mine ? "onAccent" : "default"}
                        />
                      </p>
                    )}
                    {r.m.images && r.m.images.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {r.m.images.map((img, idx) => {
                          const src = thumbUrl(img);
                          if (!src)
                            return (
                              <Skeleton
                                key={img.id}
                                className="h-28 w-36 rounded-lg border border-line"
                              />
                            );
                          return (
                            <button
                              key={img.id}
                              type="button"
                              onClick={() => void openLightbox(img)}
                              className={cn(
                                "pressable block overflow-hidden rounded-lg border transition-colors duration-150",
                                r.mine
                                  ? "border-black/15 hover:border-black/30 active:border-black/40"
                                  : "border-line hover:border-line-strong active:border-line-strong"
                              )}
                              // Every thumbnail in a bubble used to share one
                              // label, so a rotor listed N identical entries.
                              aria-label={
                                (r.m.images?.length ?? 1) > 1
                                  ? `View image ${idx + 1} of ${r.m.images?.length} full size`
                                  : "View image full size"
                              }
                            >
                              <Image
                                src={src}
                                alt=""
                                width={img.width ?? 240}
                                height={img.height ?? 160}
                                unoptimized
                                className="h-28 w-auto max-w-56 object-cover"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {/* The time shows once per run, under it — the rest keep it
                        for screen readers, as the bubble's hover title on
                        desktop, and on touch a tap on the bubble shows it. */}
                    {!r.lastInRun && <span className="sr-only">{r.timeLabel}</span>}
                  </div>
                  {showMenu && (
                    <MessageMenu
                      messageId={r.m.id}
                      body={r.m.body}
                      senderLabel={r.mine ? "your message" : r.senderName}
                      onReply={canReply ? () => startReply(r) : undefined}
                      canReport={!r.mine}
                      // Opens into the open side, away from the bubble.
                      align={r.mine ? "right" : "left"}
                      onOpenSheet={() => openMenu(r.m.id)}
                    />
                  )}
                </div>
                {unsent && (
                  <div className="flex flex-wrap items-center justify-end gap-x-1 px-1 pt-1">
                    <span role="status" className="text-xs text-danger">
                      Not sent.
                      {unsent.lostImages && " Its images are gone, attach them again."}
                    </span>
                    {canReply && (r.m.body || r.m.task_id || unsent.files.length > 0) && (
                      <button
                        type="button"
                        onClick={() => retry(r.m.id)}
                        className={buttonClasses("ghost", "sm")}
                      >
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => discard(r.m.id)}
                      className={buttonClasses("ghost", "sm")}
                    >
                      Discard
                    </button>
                  </div>
                )}
                {!unsent && (r.lastInRun || timeFor === r.m.id) && (
                  <div
                    className={cn(
                      "flex items-center gap-2 pt-1",
                      avatarSlot ? "ps-10" : "px-1"
                    )}
                  >
                    {r.lastInRun ? (
                      <span className="font-mono text-xs text-faint">
                        {r.timeLabel}
                        {r.seenLabel ? ` · ${r.seenLabel}` : ""}
                      </span>
                    ) : (
                      // Revealed by a tap (touch). aria-hidden: the bubble's own
                      // sr-only time already says it.
                      <span aria-hidden className="font-mono text-xs text-faint">
                        {r.timeLabel}
                      </span>
                    )}
                    {/* Touch: a tap on the bubble also puts a ⋯ beside its
                        time, the visible way to Reply / Copy text / Report
                        that doesn't depend on knowing the long-press. The
                        pill is 24px; the invisible ::after makes the hit
                        area 44px. Desktop never sets timeFor. */}
                    {showMenu && timeFor === r.m.id && (
                      <button
                        type="button"
                        onClick={() => openMenu(r.m.id)}
                        aria-label={`Message actions for ${r.mine ? "your message" : r.senderName}`}
                        className="chrome pressable relative hidden h-6 items-center rounded-full bg-raised px-2 text-muted after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] touch:inline-flex"
                      >
                        <MoreHorizontal className="size-4" aria-hidden />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* Outside the scroll container on purpose: appearing and vanishing inside
          it would move the reader's place and fight the scroll anchoring above.
          It reserves no height when nobody is typing — a permanently-reserved
          row is more visually distracting than the line arriving. */}
      {typists.length > 0 && (
        <p
          aria-live="polite"
          className="flex items-center gap-2 px-1 pb-2 text-[calc(12px*var(--text-scale,1))] text-faint"
        >
          <span className="flex items-center gap-1 rounded-full bg-raised px-2.5 py-2" aria-hidden>
            {[0, 150, 300].map((d) => (
              <span
                key={d}
                className="size-1.5 rounded-full bg-muted motion-safe:animate-[typing-dot_1.1s_ease-in-out_infinite]"
                style={{ animationDelay: `${d}ms` }}
              />
            ))}
          </span>
          {typingLabel(members, typists)}
        </p>
      )}

      {readOnly ? (
        <div className={cn("pt-2", PANE_FOOT_PB)}>
          <p className="py-2 text-center text-[calc(13px*var(--text-scale,1))] text-faint">
            This conversation is closed.{" "}
            {members[otherId ?? ""]?.name
              ? `${members[otherId ?? ""]!.name} is no longer on the work team.`
              : "They are no longer on the work team."}
          </p>
        </div>
      ) : blockedName && otherId ? (
        <div className={cn("pt-2", PANE_FOOT_PB)}>
          <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 py-2 text-center text-[calc(13px*var(--text-scale,1))] text-faint">
            <span>
              You blocked {blockedName}. Unblock to message.
            </span>
            <button
              type="button"
              disabled={unblocking}
              onClick={async () => {
                setUnblocking(true);
                const res = await unblockUser(otherId);
                setUnblocking(false);
                if (!res.ok) {
                  haptic("error");
                  toastError(res.message);
                  return;
                }
                haptic("success");
                toastSuccess(`Unblocked ${blockedName}.`);
              }}
              className={buttonClasses("ghost", "sm")}
            >
              {unblocking ? "Unblocking…" : "Unblock"}
            </button>
          </p>
        </div>
      ) : viewOnly ? (
        <div className={cn("pt-2", PANE_FOOT_PB)}>
          <p className="py-2 text-center text-[calc(13px*var(--text-scale,1))] text-faint">
            You have view-only access, so you can read messages but not send them.
          </p>
        </div>
      ) : (
        <Composer
          ref={composerRef}
          onSend={handleSend}
          // Desktop only: the composer skips it on touch, where it would raise
          // the keyboard over the thread you opened to read.
          autoFocus
          draftKey={draftKey}
          onTyping={notifyTyping}
          // Group chat only: a DM's recipient is notified anyway, so @ there
          // would just be a second bell for the same message.
          mentionable={mentionable}
        />
      )}

      {menuRow && (
        <MessageActionSheet
          open={menu?.open ?? false}
          onClose={() => setMenu((m) => (m ? { ...m, open: false } : m))}
          title={`${menuRow.mine ? "You" : menuRow.senderName} · ${menuRow.timeLabel}`}
          messageId={menuRow.m.id}
          body={menuRow.m.body}
          onReply={canReply ? () => startReply(menuRow) : undefined}
          canReport={!menuRow.mine}
        />
      )}

      {lightbox && (
        <Lightbox
          url={lightbox.url}
          width={lightbox.width}
          height={lightbox.height}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
