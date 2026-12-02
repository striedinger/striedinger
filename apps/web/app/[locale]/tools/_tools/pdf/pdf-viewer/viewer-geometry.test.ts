import { describe, expect, it } from "vitest";

import {
  cssPixelsPerPoint,
  findPageIndexAt,
  getPageSize,
  getVisiblePageRange,
  layoutPages,
  resolveZoomScale,
  stepZoomPercent,
  toPixelRectangle,
} from "./viewer-geometry";

const letter = { rotate: 0, view: [0, 0, 612, 792] as const };

describe("getPageSize", () => {
  it("swaps width and height for sideways pages", () => {
    expect(getPageSize({ ...letter, rotate: 90 })).toEqual({ height: 612, width: 792 });
    expect(getPageSize({ ...letter, rotate: -180 })).toEqual({ height: 792, width: 612 });
  });
});

describe("resolveZoomScale", () => {
  const size = { height: 792, width: 612 };

  it("fits the width of the available area", () => {
    expect(resolveZoomScale("fit-width", size, { height: 300, width: 612 })).toBeCloseTo(1);
  });

  it("fits the whole page when the height is the tighter limit", () => {
    expect(resolveZoomScale("fit-page", size, { height: 396, width: 612 })).toBeCloseTo(0.5);
  });

  it("treats numbers as percentages of the printed size", () => {
    expect(resolveZoomScale(150, size, { height: 1, width: 1 })).toBeCloseTo(
      1.5 * cssPixelsPerPoint,
    );
  });
});

describe("stepZoomPercent", () => {
  it("moves to the neighboring preset", () => {
    expect(stepZoomPercent(cssPixelsPerPoint, 1)).toBe(125);
    expect(stepZoomPercent(cssPixelsPerPoint * 1.1, -1)).toBe(100);
  });

  it("stays at the last preset at either end", () => {
    expect(stepZoomPercent(cssPixelsPerPoint * 4, 1)).toBe(400);
    expect(stepZoomPercent(cssPixelsPerPoint * 0.25, -1)).toBe(25);
  });
});

describe("page layout", () => {
  const layout = layoutPages(
    [
      { height: 100, width: 50 },
      { height: 200, width: 80 },
      { height: 100, width: 50 },
    ],
    1,
    10,
  );

  it("stacks pages with gaps", () => {
    expect(layout.tops).toEqual([10, 120, 330]);
    expect(layout.totalHeight).toBe(440);
    expect(layout.maximumWidth).toBe(80);
  });

  it("finds the page at an offset", () => {
    expect(findPageIndexAt(layout.tops, 0)).toBe(0);
    expect(findPageIndexAt(layout.tops, 125)).toBe(1);
    expect(findPageIndexAt(layout.tops, 1000)).toBe(2);
  });

  it("skips a page whose bottom is above the visible band", () => {
    expect(getVisiblePageRange(layout, 115, 340)).toEqual({ first: 1, last: 2 });
  });
});

describe("toPixelRectangle", () => {
  const rectangle = [100, 700, 200, 720] as const;

  it("flips the y axis for upright pages", () => {
    expect(toPixelRectangle(rectangle, letter, 2)).toEqual({
      height: 40,
      width: 200,
      x: 200,
      y: 144,
    });
  });

  it("follows the page rotation", () => {
    expect(toPixelRectangle(rectangle, { ...letter, rotate: 90 }, 1)).toEqual({
      height: 100,
      width: 20,
      x: 700,
      y: 100,
    });
    expect(toPixelRectangle(rectangle, { ...letter, rotate: 180 }, 1)).toEqual({
      height: 20,
      width: 100,
      x: 412,
      y: 700,
    });
  });
});
