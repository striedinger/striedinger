import { describe, expect, it } from "vitest";

import { extractPalette } from "./extract-palette";

function createPixels(
  regions: readonly [color: [number, number, number, number], count: number][],
) {
  const pixels: number[] = [];
  for (const [color, count] of regions) {
    for (let index = 0; index < count; index += 1) pixels.push(...color);
  }
  return new Uint8ClampedArray(pixels);
}

const image = createPixels([
  [[220, 20, 60, 255], 500],
  [[30, 144, 255, 255], 300],
  [[250, 250, 250, 255], 200],
  [[0, 255, 0, 0], 400],
]);

describe("extractPalette", function () {
  for (const method of ["kmeans", "median-cut"] as const) {
    it(`finds solid regions and their shares with ${method}`, function () {
      expect(extractPalette(image, 3, method)).toEqual([
        { color: [220, 20, 60], share: 0.5 },
        { color: [30, 144, 255], share: 0.3 },
        { color: [250, 250, 250], share: 0.2 },
      ]);
    });
  }

  it("never returns more colors than distinct pixels allow", function () {
    const palette = extractPalette(createPixels([[[10, 10, 10, 255], 2]]), 8, "kmeans");
    const shares = palette.reduce(function sumShares(total, entry) {
      return total + entry.share;
    }, 0);
    expect(shares).toBeCloseTo(1);
    expect(
      palette.every(function isDark(entry) {
        return entry.color[0] === 10;
      }),
    ).toBe(true);
  });

  it("ignores fully transparent images", function () {
    expect(extractPalette(createPixels([[[1, 2, 3, 0], 10]]), 4, "median-cut")).toEqual([]);
  });
});
