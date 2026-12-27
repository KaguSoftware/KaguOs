import type { Message } from "@/lib/types";

/**
 * Lines that failed to send, kept per thread beside its draft so they survive
 * leaving the thread or a reload. Files can't be stored, only the words and the
 * reply/task they carried.
 */
export type UnsentLine = {
  message: Message;
  mentions: string[];
  /** It had images, which are gone once the page that held them is. */
  lostImages: boolean;
};

const EVENT = "kagu:unsent";
const storageKey = (draftKey: string) => `${draftKey}:unsent`;

export function readUnsent(draftKey: string): UnsentLine[] {
  try {
    const raw = window.localStorage.getItem(storageKey(draftKey));
    const lines: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(lines) ? lines : [];
  } catch {
    return [];
  }
}

function write(draftKey: string, lines: UnsentLine[]) {
  try {
    if (lines.length > 0)
      window.localStorage.setItem(storageKey(draftKey), JSON.stringify(lines));
    else window.localStorage.removeItem(storageKey(draftKey));
  } catch {
    // Storage unavailable; the line lives only as long as the open thread.
  }
}

export function saveUnsent(draftKey: string, line: UnsentLine) {
  write(draftKey, [
    ...readUnsent(draftKey).filter((l) => l.message.id !== line.message.id),
    line,
  ]);
  // The thread that sent this may have been closed and reopened since.
  window.dispatchEvent(new CustomEvent(EVENT, { detail: draftKey }));
}

export function dropUnsent(draftKey: string, id: string) {
  const lines = readUnsent(draftKey);
  const kept = lines.filter((l) => l.message.id !== id);
  if (kept.length !== lines.length) write(draftKey, kept);
}

export function onUnsent(draftKey: string, load: () => void) {
  const listener = (e: Event) => {
    if ((e as CustomEvent<string>).detail === draftKey) load();
  };
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
