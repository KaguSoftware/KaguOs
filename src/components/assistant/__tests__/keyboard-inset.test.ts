/** How the composer decides how far the phone keyboard reaches up the page. */
import { describe, expect, it } from "vitest";
import { iphoneKeyboardGuess, keyboardInset } from "../use-keyboard-inset";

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

describe("iphoneKeyboardGuess", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KaguOsApp/1.1.0 (ios)";

  it("is the standard keyboard height for the iPhone's screen, so the first open isn't late", () => {
    expect(iphoneKeyboardGuess(iphone, 393, 852, false)).toBe(336);
    expect(iphoneKeyboardGuess(iphone, 430, 932, false)).toBe(346);
    expect(iphoneKeyboardGuess(iphone, 375, 667, false)).toBe(260);
  });

  it("doesn't guess in landscape or off the iPhone", () => {
    expect(iphoneKeyboardGuess(iphone, 393, 852, true)).toBe(0);
    expect(iphoneKeyboardGuess("Mozilla/5.0 (Linux; Android 16; Pixel 10) Chrome/140 Mobile", 412, 915, false)).toBe(0);
    expect(iphoneKeyboardGuess("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", 1512, 982, false)).toBe(0);
  });
});
