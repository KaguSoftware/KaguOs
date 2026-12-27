import { useState } from "react";

/**
 * A server value with an optimistic lead: shows `server` until `lead(next)`,
 * then `next` until fresh server data arrives. `drop()` is the rollback: it
 * falls back to whatever the server says NOW, not to what it said at click
 * time, so a refused write can't put a stale value back.
 */
export function useServerValue<T extends string>(server: T) {
  const [led, setLed] = useState<T | null>(null);
  const [seen, setSeen] = useState(server);
  // During render, not in an effect, so the old value never paints.
  if (seen !== server) {
    setSeen(server);
    setLed(null);
  }
  return [led ?? server, (next: T) => setLed(next), () => setLed(null)] as const;
}

/**
 * Text being edited over a live server value. An untouched field follows the
 * server; one the user has changed keeps their text. Without this a stale
 * field looks edited, and leaving it saves old text over a teammate's.
 */
export function useServerDraft(server: string) {
  const [draft, setDraft] = useState(server);
  // The server text the draft started from. It stays put while the user has
  // changes, so typing something and undoing it counts as untouched again.
  const [base, setBase] = useState(server);
  if (base !== server && (draft === base || draft === server)) {
    setBase(server);
    setDraft(server);
  }
  return [draft, setDraft] as const;
}
