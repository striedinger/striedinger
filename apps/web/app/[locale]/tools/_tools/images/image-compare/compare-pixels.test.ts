import { describe, expect, it } from "vitest";

import { comparePixels, getComparisonSize } from "./compare-pixels";

function pixels(...values: number[][]) {
  return new Uint8ClampedArray(values.flat());
}

describe("comparePixels", function () {
  const first = pixels([10, 10, 10, 255], [100, 100, 100, 255], [0, 0, 0, 255]);
  const second = pixels([10, 10, 10, 255], [104, 100, 100, 255], [0, 50, 0, 255]);

  it("counts pixels whose channels differ beyond the tolerance", function () {
    expect(comparePixels(first, second, 0, 1).differingPixels).toBe(2);
    expect(comparePixels(first, second, 5, 1).differingPixels).toBe(1);
    expect(comparePixels(first, second, 5, 1).totalPixels).toBe(3);
  });

  it("draws amplified absolute differences on opaque black", function () {
    const { diff } = comparePixels(first, second, 0, 3);
    expect(Array.from(diff.slice(0, 4))).toEqual([0, 0, 0, 255]);
    expect(Array.from(diff.slice(4, 8))).toEqual([12, 0, 0, 255]);
    expect(Array.from(diff.slice(8, 12))).toEqual([0, 150, 0, 255]);
  });

  it("treats transparency changes as differences", function () {
    const { differingPixels } = comparePixels(pixels([0, 0, 0, 0]), pixels([0, 0, 0, 255]), 10, 1);
    expect(differingPixels).toBe(1);
  });
});

describe("getComparisonSize", function () {
  it("scales the first image down to the limit", function () {
    expect(getComparisonSize(4000, 2000, 2048)).toEqual({ width: 2048, height: 1024 });
    expect(getComparisonSize(400, 200, 2048)).toEqual({ width: 400, height: 200 });
  });
});
