import { describe, expect, it } from "vitest";
import { shouldRefreshForChat } from "@/components/shell/chat-refresh";
import { GROUP_THREAD } from "@/lib/messages-shared";

const ask = (
  table: string,
  row: Record<string, unknown>,
  open: string,
  looking = true
) =>
  shouldRefreshForChat(
    { table, new: row, old: {} },
    { open, meId: "me", looking }
  );

describe("shouldRefreshForChat", () => {
  it("ignores a teammate's read marker outside the group thread", () => {
    expect(ask("message_reads", { user_id: "ali" }, "")).toBe(false);
    expect(ask("message_reads", { user_id: "ali" }, "sara")).toBe(false);
    expect(ask("message_reads", { user_id: "me" }, "")).toBe(true);
  });

  it("in the group thread, follows teammates' markers but not mine", () => {
    expect(ask("message_reads", { user_id: "ali" }, GROUP_THREAD)).toBe(true);
    expect(ask("message_reads", { user_id: "me" }, GROUP_THREAD)).toBe(false);
  });

  it("follows my own group marker from another device while this tab is hidden", () => {
    expect(ask("message_reads", { user_id: "me" }, GROUP_THREAD, false)).toBe(true);
  });

  it("refreshes for messages outside the open thread", () => {
    const dm = { sender_id: "ali", recipient_id: "me" };
    expect(ask("messages", dm, "")).toBe(true);
    expect(ask("messages", dm, "sara")).toBe(true);
    expect(ask("messages", dm, GROUP_THREAD)).toBe(true);
  });

  it("skips the open thread's messages only while someone is looking", () => {
    const dm = { sender_id: "ali", recipient_id: "me" };
    const group = { sender_id: "ali", recipient_id: null };
    expect(ask("messages", dm, "ali")).toBe(false);
    expect(ask("messages", dm, "ali", false)).toBe(true);
    expect(ask("messages", group, GROUP_THREAD)).toBe(false);
    expect(ask("messages", group, GROUP_THREAD, false)).toBe(true);
  });

  it("never refreshes for my own lines in the open thread", () => {
    expect(ask("messages", { sender_id: "me", recipient_id: "ali" }, "ali", false)).toBe(false);
  });
});
