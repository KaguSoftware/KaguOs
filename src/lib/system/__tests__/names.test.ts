import { expect, it } from "vitest";
import { isQuiet } from "../names";

const quiet = (name: string, from: string, now: string) => isQuiet({ name, checked_at: from }, new Date(now));

it("notices a daily job that missed a day, but not one that started late", () => {
  expect(quiet("daily", "2027-01-04T06:00:00Z", "2027-01-05T06:59:00Z")).toBe(false);
  expect(quiet("daily", "2027-01-04T06:00:00Z", "2027-01-06T06:00:00Z")).toBe(true);
});
it("lets the weekday job rest over a weekend", () => {
  expect(quiet("finance", "2027-01-01T13:30:00Z", "2027-01-04T06:00:00Z")).toBe(false);
  expect(quiet("finance", "2027-01-01T13:30:00Z", "2027-01-05T06:00:00Z")).toBe(true);
});
it("never calls something quiet that only runs when needed", () => {
  expect(quiet("email", "2020-01-01T00:00:00Z", "2027-01-04T06:00:00Z")).toBe(false);
});
