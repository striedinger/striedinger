import { describe, expect, it } from "vitest";

import {
  fitWithin,
  getAnchoredCenter,
  getRotatedBounds,
  getStraightenZoom,
  largestRectWithAspect,
  limitPixelCount,
  moveRectWithin,
  rectFromPoints,
  resizeRect,
} from "./geometry";

const bounds = { width: 400, height: 300 };

describe("sizing", function () {
  it("fits within a box without enlarging", function () {
    expect(fitWithin({ width: 4000, height: 3000 }, 1000)).toEqual({ width: 1000, height: 750 });
    expect(fitWithin({ width: 200, height: 100 }, 1000)).toEqual({ width: 200, height: 100 });
  });

  it("keeps the aspect ratio while limiting the pixel count", function () {
    const size = limitPixelCount({ width: 8000, height: 6000 }, 12_000_000);
    expect(size.width * size.height).toBeLessThanOrEqual(12_000_000);
    expect(size.width / size.height).toBeCloseTo(4 / 3, 2);
  });

  it("finds the largest centered rectangle with an aspect ratio", function () {
    expect(largestRectWithAspect(bounds, 1)).toEqual({ x: 50, y: 0, width: 300, height: 300 });
    expect(largestRectWithAspect(bounds, 16 / 9)).toEqual({
      x: 0,
      y: 37.5,
      width: 400,
      height: 225,
    });
  });
});

describe("rectangles", function () {
  it("builds a rectangle from points in any order", function () {
    expect(rectFromPoints({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
      width: 40,
      height: 60,
    });
  });

  it("moves a rectangle but stops it at the edges", function () {
    const rect = { x: 300, y: 200, width: 80, height: 60 };
    expect(moveRectWithin(rect, { x: 100, y: -500 }, bounds)).toEqual({
      x: 320,
      y: 0,
      width: 80,
      height: 60,
    });
  });

  it("resizes freely from a corner, keeping the opposite corner", function () {
    const rect = { x: 100, y: 100, width: 100, height: 100 };
    expect(resizeRect(rect, "se", { x: 50, y: 20 }, bounds, null)).toEqual({
      x: 100,
      y: 100,
      width: 150,
      height: 120,
    });
    expect(resizeRect(rect, "nw", { x: 500, y: 0 }, bounds, null, 10)).toEqual({
      x: 190,
      y: 100,
      width: 10,
      height: 100,
    });
  });

  it("keeps an aspect ratio and the bounds while resizing", function () {
    const rect = { x: 100, y: 100, width: 100, height: 100 };
    const square = resizeRect(rect, "se", { x: 60, y: 10 }, bounds, 1);
    expect(square).toEqual({ x: 100, y: 100, width: 160, height: 160 });
    const clamped = resizeRect(rect, "se", { x: 900, y: 900 }, bounds, 1);
    expect(clamped.x + clamped.width).toBeLessThanOrEqual(400);
    expect(clamped.y + clamped.height).toBeLessThanOrEqual(300);
    expect(clamped.width).toBeCloseTo(clamped.height);
    const wide = resizeRect(rect, "e", { x: 60, y: 0 }, bounds, 2);
    expect(wide.width / wide.height).toBeCloseTo(2);
    expect(wide.y + wide.height / 2).toBeCloseTo(150);
  });
});

describe("rotation", function () {
  it("needs no zoom when level and more zoom at steeper angles", function () {
    expect(getStraightenZoom({ width: 400, height: 300 }, 0)).toBe(1);
    const small = getStraightenZoom({ width: 400, height: 300 }, 5);
    const large = getStraightenZoom({ width: 400, height: 300 }, -20);
    expect(small).toBeGreaterThan(1);
    expect(large).toBeGreaterThan(small);
  });

  it("measures the bounds of a rotated box", function () {
    const bounds90 = getRotatedBounds({ width: 100, height: 20 }, 90);
    expect(bounds90.width).toBeCloseTo(20);
    expect(bounds90.height).toBeCloseTo(100);
  });
});

describe("anchors", function () {
  it("places an item at each anchor with a margin", function () {
    const container = { width: 1000, height: 500 };
    const item = { width: 100, height: 50 };
    expect(getAnchoredCenter("top-left", container, item, 10)).toEqual({ x: 60, y: 35 });
    expect(getAnchoredCenter("center", container, item, 10)).toEqual({ x: 500, y: 250 });
    expect(getAnchoredCenter("bottom-right", container, item, 10)).toEqual({ x: 940, y: 465 });
  });
});
