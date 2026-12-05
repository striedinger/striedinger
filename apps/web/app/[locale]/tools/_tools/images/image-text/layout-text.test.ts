import { describe, expect, it } from "vitest";

import { fitTextToBox, getTextBlockHeight, wrapText } from "./layout-text";

function measureMonospace(text: string, size: number) {
  return text.length * size * 0.5;
}

describe("wrapText", function () {
  it("wraps words to the width and keeps line breaks", function () {
    expect(wrapText("one two three four", 40, measureMonospace, 10)).toEqual([
      "one two",
      "three",
      "four",
    ]);
    expect(wrapText("top\n\nbottom", 100, measureMonospace, 10)).toEqual(["top", "", "bottom"]);
  });

  it("breaks a word that is wider than a line", function () {
    expect(wrapText("abcdefghij", 20, measureMonospace, 10)).toEqual(["abcd", "efgh", "ij"]);
  });
});

describe("fitTextToBox", function () {
  it("uses the largest size that fits the box", function () {
    const box = { width: 300, height: 100 };
    const { size, lines } = fitTextToBox("WHEN THE CODE WORKS", box, measureMonospace, {
      min: 8,
      max: 200,
    });
    const widest = Math.max(
      ...lines.map(function measureLine(line) {
        return measureMonospace(line, size);
      }),
    );
    expect(widest).toBeLessThanOrEqual(box.width);
    expect(getTextBlockHeight(lines.length, size)).toBeLessThanOrEqual(box.height);
    const larger = fitTextToBox("WHEN THE CODE WORKS", box, measureMonospace, {
      min: size + 2,
      max: size + 2,
    });
    const largerHeight = getTextBlockHeight(larger.lines.length, larger.size);
    const largerWidest = Math.max(
      ...larger.lines.map(function measureLine(line) {
        return measureMonospace(line, larger.size);
      }),
    );
    expect(Math.max(largerHeight / box.height, largerWidest / box.width)).toBeGreaterThan(1);
  });

  it("stops at the maximum for short text and the minimum for long text", function () {
    expect(
      fitTextToBox("Hi", { width: 1000, height: 1000 }, measureMonospace, { min: 8, max: 72 }).size,
    ).toBe(72);
    expect(
      fitTextToBox("a ".repeat(500), { width: 50, height: 20 }, measureMonospace, {
        min: 8,
        max: 72,
      }).size,
    ).toBe(8);
  });
});
