import { describe, expect, it } from "vitest";

import { alignPages, diffPixels, highlightDifferences, overlayPixels } from "./pixel-diff";

const white = [255, 255, 255, 255];
const black = [0, 0, 0, 255];

function image(...pixels: number[][]) {
  return new Uint8ClampedArray(pixels.flat());
}

describe("diffPixels", function () {
  it("counts pixels that changed beyond the threshold", function () {
    const result = diffPixels(
      image(white, white, black, white),
      image(white, [250, 250, 250, 255], white, black),
    );
    expect(result.changed).toBe(2);
    expect(result.ratio).toBe(0.5);
    expect([...result.mask]).toEqual([0, 0, 1, 1]);
  });
});

describe("overlayPixels", function () {
  it("shows removed ink red, added ink blue, and shared ink black", function () {
    const output = overlayPixels(
      image(black, white, black, white),
      image(white, black, black, white),
    );
    expect([...output]).toEqual([255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255]);
  });
});

describe("highlightDifferences", function () {
  it("paints changes and fades the rest", function () {
    const output = highlightDifferences(image(black, black), new Uint8Array([1, 0]));
    expect(Array.from(output.subarray(0, 4))).toEqual([255, 45, 85, 255]);
    expect(output[4]).toBeGreaterThan(180);
  });
});

describe("alignPages", function () {
  it("pairs pages one to one without an offset", function () {
    expect(alignPages(2, 3, 0)).toEqual([
      { first: 0, second: 0 },
      { first: 1, second: 1 },
      { first: null, second: 2 },
    ]);
  });

  it("skips an inserted cover page in the second document", function () {
    expect(alignPages(2, 3, 1)).toEqual([
      { first: null, second: 0 },
      { first: 0, second: 1 },
      { first: 1, second: 2 },
    ]);
  });

  it("handles a page removed from the start of the second document", function () {
    expect(alignPages(3, 2, -1)).toEqual([
      { first: 0, second: null },
      { first: 1, second: 0 },
      { first: 2, second: 1 },
    ]);
  });
});
