import { describe, expect, it } from "vitest";

import { computeCombineLayout, scaleLayout, type CombineOptions } from "./combine-layout";

const options: CombineOptions = {
  alignment: "center",
  columns: 2,
  direction: "vertical",
  padding: 0,
  sizeMatching: "original",
  spacing: 0,
};

const sizes = [
  { width: 100, height: 50 },
  { width: 200, height: 100 },
];

describe("computeCombineLayout", function () {
  it("stacks images and centers narrower ones", function () {
    const layout = computeCombineLayout(sizes, { ...options, spacing: 10, padding: 5 });
    expect([layout.width, layout.height]).toEqual([210, 170]);
    expect(layout.placements).toEqual([
      { width: 100, height: 50, x: 55, y: 5 },
      { width: 200, height: 100, x: 5, y: 65 },
    ]);
  });

  it("aligns stacked images to the start or end", function () {
    expect(computeCombineLayout(sizes, { ...options, alignment: "end" }).placements[0]?.x).toBe(
      100,
    );
    expect(computeCombineLayout(sizes, { ...options, alignment: "start" }).placements[0]?.x).toBe(
      0,
    );
  });

  it("matches widths when stacking", function () {
    const layout = computeCombineLayout(sizes, { ...options, sizeMatching: "largest" });
    expect(layout.placements[0]).toEqual({ width: 200, height: 100, x: 0, y: 0 });
    expect(layout.height).toBe(200);
  });

  it("matches heights side by side", function () {
    const layout = computeCombineLayout(sizes, {
      ...options,
      direction: "horizontal",
      sizeMatching: "smallest",
      spacing: 4,
    });
    expect(layout.placements[1]).toEqual({ width: 100, height: 50, x: 104, y: 0 });
    expect([layout.width, layout.height]).toEqual([204, 50]);
  });

  it("places images in grid cells row by row", function () {
    const layout = computeCombineLayout([...sizes, ...sizes], {
      ...options,
      direction: "grid",
      spacing: 10,
    });
    expect([layout.width, layout.height]).toEqual([410, 210]);
    expect(layout.placements[3]).toEqual({ width: 200, height: 100, x: 210, y: 110 });
  });

  it("scales the whole layout", function () {
    const layout = scaleLayout(computeCombineLayout(sizes, options), 0.5);
    expect([layout.width, layout.height]).toEqual([100, 75]);
  });
});
