import { describe, expect, it } from "vitest";
import { REMOVED_BODY } from "@/components/messages/moderation";
import {
  findTemp,
  isDelivered,
  mergePage,
  withRemovedQuotes,
} from "@/components/messages/thread-merge";
import type { Message } from "@/lib/types";

const msg = (id: string, minute: number, over: Partial<Message> = {}): Message => ({
  id,
  sender_id: "them",
  recipient_id: "me",
  body: id,
  read_at: null,
  created_at: `2026-01-01T10:${String(minute).padStart(2, "0")}:00.000Z`,
  reply_to_id: null,
  task_id: null,
  ...over,
});
const ids = (rows: Message[]) => rows.map((m) => m.id);

describe("mergePage", () => {
  it("files missed rows between held ones and keeps older history", () => {
    const held = [msg("a", 1), msg("b", 2), msg("live", 9)];
    const page = [msg("b", 2), msg("missed", 5), msg("live", 9)];
    expect(ids(mergePage(held, page, "me"))).toEqual(["a", "b", "missed", "live"]);
  });

  it("lets go of rows behind a gap, but never an unsent line", () => {
    const temp = msg("temp-1", 3, { sender_id: "me" });
    const held = [msg("a", 1), temp, msg("live", 9)];
    expect(ids(mergePage(held, [msg("x", 6), msg("y", 7)], "me", true))).toEqual([
      "temp-1",
      "x",
      "y",
      "live",
    ]);
  });

  it("settles a temp whose row arrived, not an old line with the same words", () => {
    const temp = msg("temp-1", 5, { sender_id: "me", body: "ok" });
    const sent = msg("real", 5, { sender_id: "me", body: "ok" });
    expect(ids(mergePage([temp], [sent], "me"))).toEqual(["real"]);
    const old = msg("old", 1, { sender_id: "me", body: "ok" });
    expect(ids(mergePage([temp], [old], "me"))).toEqual(["old", "temp-1"]);
  });
});

describe("isDelivered", () => {
  it("matches my saved line, not an earlier one, theirs, or a photo", () => {
    const temp = msg("temp-1", 5, { sender_id: "me", body: "ok" });
    const row = (minute: number, over: Partial<Message> = {}) =>
      msg("r", minute, { sender_id: "me", body: "ok", ...over });
    expect(isDelivered(temp, row(5))).toBe(true);
    expect(isDelivered(temp, row(1))).toBe(false);
    expect(isDelivered(temp, row(5, { sender_id: "them" }))).toBe(false);
    expect(isDelivered({ ...temp, body: "" }, row(5, { body: "" }))).toBe(false);
  });
});

describe("findTemp", () => {
  it("prefers a line in flight and never matches a failed photo", () => {
    const failed = msg("temp-f", 1, { body: "ok" });
    const flying = msg("temp-p", 2, { body: "ok" });
    const isFailed = (id: string) => id === "temp-f";
    const row = msg("r", 3, { body: "ok" });
    expect(findTemp([failed, flying], row, isFailed)?.id).toBe("temp-p");
    expect(findTemp([failed], row, isFailed)?.id).toBe("temp-f");
    const photo = { ...failed, body: "" };
    expect(findTemp([photo], { ...row, body: "" }, isFailed)).toBeUndefined();
  });

  it("matches a photo in flight only when there is just one", () => {
    const a = msg("temp-a", 1, { body: "" });
    const b = msg("temp-b", 2, { body: "" });
    const row = msg("r", 3, { body: "" });
    expect(findTemp([a], row, () => false)?.id).toBe("temp-a");
    expect(findTemp([a, b], row, () => false)).toBeUndefined();
  });
});

describe("withRemovedQuotes", () => {
  it("blanks quotes of a removed message even when it isn't loaded", () => {
    const quote = { id: "gone", sender_id: "them", body: "secret", has_image: true };
    const [reply] = withRemovedQuotes([msg("r", 1, { reply_to: quote })], "gone");
    expect(reply!.reply_to).toMatchObject({ body: REMOVED_BODY, has_image: false });
  });
});
