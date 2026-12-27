import { beforeEach, describe, expect, it, vi } from "vitest";
import { BrainError } from "../brain";

const brain = vi.hoisted(() => ({ approve: vi.fn(), draft: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/data/session", () => ({ blockIfShowcase: vi.fn(), getSessionContext: vi.fn(), getUserId: vi.fn() }));
vi.mock("../access", () => ({ assistantBrain: async () => ({ brain }) }));

import { approveDraft } from "@/lib/actions/assistant";

const approve = () => approveDraft("7f0c1f5e-6a5c-4a55-9d0a-0d3a4b1c2d3e", "a".repeat(64));

describe("approveDraft when the answer never came back", () => {
  beforeEach(() => {
    brain.approve.mockReset().mockRejectedValue(new BrainError("unreachable", "Can't reach the assistant.", 503));
    brain.draft.mockReset();
  });

  it("reports what the draft became", async () => {
    brain.draft.mockResolvedValue({ status: "executed" });
    expect(await approve()).toMatchObject({ ok: true, data: { status: "executed" } });
  });

  it("says it may have gone through while that is unknown", async () => {
    brain.draft.mockResolvedValue({ status: "pending" });
    expect(await approve()).toMatchObject({ ok: false, message: expect.stringContaining("may have gone through") });
    brain.draft.mockRejectedValue(new Error("offline"));
    expect(await approve()).toMatchObject({ ok: false, message: expect.stringContaining("may have gone through") });
  });

  it("a refusal from the gate is reported as it is", async () => {
    brain.approve.mockRejectedValue(new BrainError("unreachable", "The gate refused.", 502));
    expect(await approve()).toEqual({ ok: false, message: "The gate refused." });
    expect(brain.draft).not.toHaveBeenCalled();
  });
});
