import { describe, expect, it } from "vitest";

import { fitTextBlock, wrapText } from "./fit-text";

function measure(text: string, fontSize: number) {
  return text.length * fontSize * 0.5;
}

const baseOptions = {
  autoFit: true,
  headline: "A headline that needs a few lines to fit",
  lineHeight: 1.1,
  maxHeight: 300,
  maxSize: 200,
  maxWidth: 600,
  measureHeadline: measure,
  measureSubtitle: measure,
  minSize: 20,
  subtitle: "With a supporting subtitle",
  subtitleLineHeight: 1.3,
  subtitleRatio: 0.4,
};

describe("wrapText", function () {
  it("wraps at word boundaries and keeps explicit line breaks", function () {
    expect(wrapText("one two three four\nfive", 50, 10, measure)).toEqual([
      "one two",
      "three four",
      "five",
    ]);
  });

  it("splits a word longer than the line", function () {
    expect(wrapText("abcdefghij", 30, 10, measure)).toEqual(["abcdef", "ghij"]);
  });
});

describe("fitTextBlock", function () {
  it("shrinks text until the block fits the box", function () {
    const block = fitTextBlock(baseOptions);
    expect(block.height).toBeLessThanOrEqual(300);
    expect(block.headlineSize).toBeLessThan(200);
    expect(block.headlineSize).toBeGreaterThan(60);
    for (const line of block.headlineLines)
      expect(measure(line, block.headlineSize)).toBeLessThanOrEqual(600);
  });

  it("uses the requested size when auto-fit is off", function () {
    expect(fitTextBlock({ ...baseOptions, autoFit: false }).headlineSize).toBe(200);
  });

  it("keeps short text at its largest size", function () {
    expect(fitTextBlock({ ...baseOptions, headline: "Hi", subtitle: "" }).headlineSize).toBe(200);
  });
});
