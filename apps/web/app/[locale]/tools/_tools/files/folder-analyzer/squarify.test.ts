import { describe, expect, it } from "vitest";

import { squarify } from "./squarify";

const bounds = { x: 0, y: 0, width: 600, height: 400 };

function overlaps(
  left: { x: number; y: number; width: number; height: number },
  right: { x: number; y: number; width: number; height: number },
) {
  const epsilon = 1e-6;
  return (
    left.x + left.width > right.x + epsilon &&
    right.x + right.width > left.x + epsilon &&
    left.y + left.height > right.y + epsilon &&
    right.y + right.height > left.y + epsilon
  );
}

describe("squarify", function () {
  const values = [6, 6, 4, 3, 2, 2, 1];
  const rects = squarify(
    values.map(function toItem(value, index) {
      return { data: index, value };
    }),
    bounds,
  );

  it("gives each item an area proportional to its value", function () {
    const scale = (600 * 400) / 24;
    for (const rect of rects) {
      expect(rect.width * rect.height).toBeCloseTo(Number(values[rect.data]) * scale, 6);
    }
  });

  it("fills the bounds without overlapping or leaving them", function () {
    for (const rect of rects) {
      expect(rect.x).toBeGreaterThanOrEqual(-1e-6);
      expect(rect.y).toBeGreaterThanOrEqual(-1e-6);
      expect(rect.x + rect.width).toBeLessThanOrEqual(600 + 1e-6);
      expect(rect.y + rect.height).toBeLessThanOrEqual(400 + 1e-6);
    }
    const pairs = rects.flatMap(function pairWithLater(rect, index) {
      return rects.slice(index + 1).map(function pair(other) {
        return [rect, other] as const;
      });
    });
    expect(
      pairs.filter(function isOverlapping([left, right]) {
        return overlaps(left, right);
      }),
    ).toEqual([]);
  });

  it("keeps rectangles close to square", function () {
    const worst = Math.max(
      ...rects.map(function aspectRatio(rect) {
        return Math.max(rect.width / rect.height, rect.height / rect.width);
      }),
    );
    expect(worst).toBeLessThan(3);
  });

  it("skips empty items and empty bounds", function () {
    expect(squarify([{ data: "a", value: 0 }], bounds)).toEqual([]);
    expect(squarify([{ data: "a", value: 5 }], { x: 0, y: 0, width: 0, height: 10 })).toEqual([]);
  });
});
