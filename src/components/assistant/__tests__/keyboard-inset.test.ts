/** How the composer decides how far the phone keyboard reaches up the page. */
import { describe, expect, it } from "vitest";
import { keyboardInset } from "../use-keyboard-inset";

describe("keyboardInset", () => {
  it("is the part of the layout viewport the keyboard covers", () => {
    expect(keyboardInset({ layoutHeight: 844, height: 508, offsetTop: 0, scale: 1 })).toBe(336);
  });

  it("subtracts what iOS already scrolled the visual viewport down by", () => {
    expect(keyboardInset({ layoutHeight: 844, height: 508, offsetTop: 300, scale: 1 })).toBe(0);
    expect(keyboardInset({ layoutHeight: 844, height: 508, offsetTop: 100, scale: 1 })).toBe(236);
  });

  it("is 0 when the keyboard resized the page itself (Android) or is closed", () => {
    expect(keyboardInset({ layoutHeight: 508, height: 508, offsetTop: 0, scale: 1 })).toBe(0);
  });

  it("ignores browser chrome, accessory bars and pinch-zoom", () => {
    expect(keyboardInset({ layoutHeight: 844, height: 790, offsetTop: 0, scale: 1 })).toBe(0);
    expect(keyboardInset({ layoutHeight: 844, height: 422, offsetTop: 0, scale: 2 })).toBe(0);
  });
});
