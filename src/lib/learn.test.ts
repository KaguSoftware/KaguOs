import { describe, expect, it } from "vitest";
import { buildStageViews } from "@/lib/learn";
import type { SprintGoal, SprintStage } from "@/lib/types";

const stage = (id: string) => ({ id, title: id }) as SprintStage;
const goal = (id: string, stage_id: string) =>
  ({ id, stage_id, title: id, is_proof: false }) as SprintGoal;

const stages = [stage("a"), stage("empty"), stage("b")];
const goals = [goal("a1", "a"), goal("b1", "b")];
const currentOf = (done: string[]) =>
  buildStageViews(stages, goals, (id) => done.includes(id)).find((v) => v.current)?.stage?.id;

describe("buildStageViews", () => {
  it("skips a stage with no goals when finding where you are", () => {
    expect(currentOf([])).toBe("a");
    expect(currentOf(["a1"])).toBe("b");
  });

  it("has no current stage once every goal is ticked, and never clears an empty one", () => {
    expect(currentOf(["a1", "b1"])).toBeUndefined();
    const views = buildStageViews(stages, goals, () => true);
    expect(views.map((v) => v.cleared)).toEqual([true, false, true]);
  });
});
