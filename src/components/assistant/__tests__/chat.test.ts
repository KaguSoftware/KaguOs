/**
 * The assistant chat as it renders on the server: who sees the live-talk
 * button, and how a cut-off (`interrupted`) answer reads.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StopReason } from "@/lib/assistant/brain-api";
import type { BrainView } from "@/lib/assistant/server";
import type { AssistantUIMessage } from "@/lib/assistant/translate";
import { CONVERSATION, SPOKEN, TURN } from "@/lib/assistant/__tests__/fixtures";

// Server actions and the toast provider aren't part of what's checked here.
vi.mock("@/lib/actions/assistant", () => ({ rateTurn: async () => ({ ok: true, message: "", data: undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ error: () => {}, success: () => {} }) }));

// The page: the admin gate passes (both are admins); the Mac says who is the owner, or nothing at all.
const brain = vi.hoisted(() => ({ view: undefined as Promise<unknown> | undefined }));
vi.mock("@/lib/assistant/access", () => ({ requireAssistantPage: async () => ({ isAdmin: true, kind: "member" }) }));
vi.mock("@/lib/assistant/server", () => ({
  getBrainView: () => brain.view,
  loadConversation: () => new Promise(() => {}),
}));

const { AssistantChat } = await import("../chat");
const { default: AssistantPage } = await import("@/app/(app)/assistant/page");

/** The page while the Mac hasn't answered; `view` never settles. */
async function renderPage(searchParams: { c?: string } = {}): Promise<string> {
  brain.view = new Promise<BrainView>(() => {});
  return renderToStaticMarkup(await AssistantPage({ searchParams: Promise.resolve(searchParams) }));
}

function render(props: { isOwner: boolean; messages?: AssistantUIMessage[]; ready?: boolean; offline?: string }): string {
  return renderToStaticMarkup(createElement(AssistantChat, { initialMessages: props.messages ?? [], isOwner: props.isOwner, offline: props.offline ?? null, ready: props.ready }));
}

function answer(stopReason: StopReason, text: string): AssistantUIMessage[] {
  return [
    { id: `${TURN}-q`, role: "user", parts: [{ type: "text", text: "what's tomorrow" }] },
    { id: TURN, role: "assistant", parts: [{ type: "text", text }], metadata: { conversationId: CONVERSATION, turnId: TURN, model: "qwen", stopReason } },
  ];
}

describe("assistant chat", () => {
  it("chat: Majed (role owner) sees the live-talk button", () => {
    expect(render({ isOwner: true })).toContain('aria-label="Start live talk"');
  });

  it("chat: another admin never sees the live-talk button", () => {
    const html = render({ isOwner: false });
    expect(html).not.toContain("Start live talk");
    expect(html).not.toContain("Talk live");
  });

  it("start screen: Majed gets example questions about his day and his messages", () => {
    const html = render({ isOwner: true, ready: true });
    for (const label of ["What needs me today?", "Any new messages?", "Who pushed what this week?", "Write an email…"]) expect(html).toContain(label);
  });

  it("start screen: another admin only gets examples the Mac will answer for them", () => {
    const html = render({ isOwner: false, ready: true });
    expect(html).toContain("Who pushed what this week?");
    expect(html).not.toMatch(/messages\?|today\?|WhatsApp message|Write an email/);
  });

  it("start screen: no examples before the Mac has answered, while it is offline, or in a chat", () => {
    expect(render({ isOwner: true })).not.toContain("Example questions");
    expect(render({ isOwner: true, ready: true, offline: "Your Mac is asleep." })).not.toContain("Example questions");
    expect(render({ isOwner: true, ready: true, messages: answer("answered", "Two lectures.") })).not.toContain("Example questions");
  });

  it("assistant page: opens with the box to type in while the Mac hasn't answered, and shows no owner's button yet", async () => {
    const html = await renderPage();
    expect(html).toContain('id="assistant-input"');
    expect(html).toContain("Ask about your day");
    expect(html).not.toContain("Start live talk");
  });

  it("assistant page: a reopened chat says it is opening instead of looking like an empty one", async () => {
    const html = await renderPage({ c: CONVERSATION });
    expect(html).toContain("Opening this chat…");
    expect(html).not.toContain("Ask about your day");
  });

  it("chat: the message list makes room under itself while the live particle field is up", () => {
    // live-field.tsx marks itself data-live-field while active; the list pads off that marker.
    expect(render({ isOwner: true })).toContain("[body:has([data-live-field])_&amp;]:pb-");
  });

  it("chat: an interrupted answer shows the spoken text with a small label, not an error note", () => {
    const html = render({ isOwner: true, messages: answer("interrupted", SPOKEN) });
    expect(html).toContain(SPOKEN);
    expect(html).toContain(">interrupted<");
    expect(html).not.toContain("Something went wrong");
  });

  it("chat: an error answer still shows the error note and no interrupted label", () => {
    const html = render({ isOwner: true, messages: answer("error", "Stopped.") });
    expect(html).toContain("Something went wrong on the assistant&#x27;s side.");
    expect(html).not.toContain(">interrupted<");
  });
});
