import { describe, expect, it } from "vitest";
import { getRedirectError } from "next/dist/client/components/redirect";
import { isGuardRedirect, redirectTarget } from "./redirect-target";

describe("redirectTarget", () => {
  it("reads the URL from the error the installed Next really throws", () => {
    expect(redirectTarget(getRedirectError("/comms", "push"))).toBe("/comms");
    expect(redirectTarget(getRedirectError("/work?a=1;2", "replace"))).toBe("/work?a=1;2");
  });

  it("ignores every other error", () => {
    expect(redirectTarget(new Error("boom"))).toBeNull();
    expect(redirectTarget(Object.assign(new Error("x"), { digest: "123456" }))).toBeNull();
    expect(redirectTarget(null)).toBeNull();
    expect(redirectTarget("NEXT_REDIRECT;push;/;307;")).toBeNull();
  });
});

describe("isGuardRedirect", () => {
  it("tells being turned away from being sent on", () => {
    expect(isGuardRedirect("/login?next=/work")).toBe(true);
    expect(isGuardRedirect("/signed-out")).toBe(true);
    expect(isGuardRedirect("/")).toBe(true);
    expect(isGuardRedirect("/portal")).toBe(true);
    expect(isGuardRedirect("/work?tab=ideas")).toBe(false);
    expect(isGuardRedirect("/comms")).toBe(false);
  });
});
