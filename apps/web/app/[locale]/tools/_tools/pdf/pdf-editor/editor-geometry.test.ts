import { describe, expect, it } from "vitest";

import {
  getArrowHead,
  getLineEnds,
  getStrokePath,
  moveRect,
  normalizeStroke,
  placePoints,
  rectFromPoints,
  resizeRect,
  smoothStroke,
} from "./editor-geometry";

const page = { height: 800, width: 600 };

describe("rectFromPoints", function () {
  it("spans two corners in any drag direction", function () {
    expect(rectFromPoints([50, 80], [10, 20])).toEqual({
      height: 60,
      left: 10,
      top: 20,
      width: 40,
    });
  });
});

describe("moveRect", function () {
  it("keeps the rectangle on the page", function () {
    const rect = { height: 50, left: 10, top: 10, width: 100 };
    expect(moveRect(rect, -40, 900, page)).toEqual({ height: 50, left: 0, top: 750, width: 100 });
  });
});

describe("resizeRect", function () {
  const rect = { height: 50, left: 100, top: 100, width: 100 };

  it("keeps the opposite corner fixed when dragging the top left handle", function () {
    expect(resizeRect(rect, "nw", -20, -10, 5, false)).toEqual({
      height: 60,
      left: 80,
      top: 90,
      width: 120,
    });
  });

  it("does not shrink below the minimum size", function () {
    expect(resizeRect(rect, "se", -500, -500, 5, false)).toEqual({
      height: 5,
      left: 100,
      top: 100,
      width: 5,
    });
  });

  it("keeps the aspect ratio when asked", function () {
    expect(resizeRect(rect, "se", 100, 0, 5, true)).toEqual({
      height: 100,
      left: 100,
      top: 100,
      width: 200,
    });
  });
});

describe("smoothStroke", function () {
  it("keeps the ends and averages the jitter between them", function () {
    expect(
      smoothStroke(
        [
          [0, 0],
          [1, 3],
          [2, 0],
        ],
        1,
      ),
    ).toEqual([
      [0, 0],
      [1, 1],
      [2, 0],
    ]);
  });
});

describe("normalizeStroke and placePoints", function () {
  it("round-trips a stroke through its bounding rectangle", function () {
    const points = [
      [10, 20],
      [30, 60],
    ] as const;
    const normalized = normalizeStroke(points, 4);
    expect(normalized.rect).toEqual({ height: 44, left: 8, top: 18, width: 24 });
    expect(placePoints(normalized.points, normalized.rect)).toEqual([
      [10, 20],
      [30, 60],
    ]);
  });
});

describe("getStrokePath", function () {
  it("curves through the midpoints between points", function () {
    expect(
      getStrokePath([
        [0, 0],
        [10, 0],
        [10, 10],
      ]),
    ).toBe("M 0 0 Q 10 0 10 5 L 10 10");
  });
});

describe("getLineEnds", function () {
  it("runs from the corner where the drag started", function () {
    expect(getLineEnds([50, 10], [10, 40])).toEqual({ from: [1, 0], to: [0, 1] });
  });
});

describe("getArrowHead", function () {
  it("puts the head's corners behind the tip, either side of the line", function () {
    const [first, second] = getArrowHead([0, 0], [100, 0], 2);
    expect(first[0]).toBeLessThan(100);
    expect(second[0]).toBeLessThan(100);
    expect(first[1] * second[1]).toBeLessThan(0);
  });
});
