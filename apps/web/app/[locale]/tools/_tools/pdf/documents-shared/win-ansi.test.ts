import { describe, expect, it } from "vitest";

import { isWinAnsiText } from "./win-ansi";

describe("isWinAnsiText", function () {
  it("accepts Western European text with typographic punctuation and line breaks", function () {
    expect(isWinAnsiText("Crème brûlée – “Œuvre” €5\nStraße")).toBe(true);
  });

  it("rejects characters the standard fonts cannot encode", function () {
    expect(isWinAnsiText("日本語")).toBe(false);
    expect(isWinAnsiText("Привет")).toBe(false);
    expect(isWinAnsiText("tab\there")).toBe(false);
  });
});
