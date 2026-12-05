import { describe, expect, it } from "vitest";

import {
  applyMatrix,
  createPageGeometry,
  getDisplayToPdfMatrix,
  normalizeRotation,
  viewRectToPdfRect,
} from "./page-geometry";

const box = { height: 800, width: 600, x: 10, y: 20 };

describe("normalizeRotation", function () {
  it("reduces any quarter turn to 0, 90, 180, or 270", function () {
    expect([normalizeRotation(-90), normalizeRotation(450), normalizeRotation(180)]).toEqual([
      270, 90, 180,
    ]);
  });
});

describe("createPageGeometry", function () {
  it("swaps the displayed width and height for quarter turns", function () {
    const geometry = createPageGeometry(box, 90);
    expect([geometry.displayWidth, geometry.displayHeight]).toEqual([800, 600]);
  });
});

describe("getDisplayToPdfMatrix", function () {
  it("maps the displayed bottom left corner to the right corner of the box for each rotation", function () {
    const corners = [0, 90, 180, 270].map(function mapOrigin(rotation) {
      return applyMatrix(getDisplayToPdfMatrix(createPageGeometry(box, rotation)), 0, 0);
    });
    expect(corners).toEqual([
      { x: 10, y: 20 },
      { x: 610, y: 20 },
      { x: 610, y: 820 },
      { x: 10, y: 820 },
    ]);
  });
});

describe("viewRectToPdfRect", function () {
  it("converts a rectangle measured from the top left to a user-space Rect", function () {
    const rect = { height: 20, left: 50, top: 100, width: 40 };
    expect(viewRectToPdfRect(createPageGeometry(box, 0), rect)).toEqual([60, 700, 100, 720]);
  });

  it("places the rectangle where it appears on a page rotated a quarter turn", function () {
    const rect = { height: 20, left: 50, top: 100, width: 40 };
    expect(viewRectToPdfRect(createPageGeometry(box, 90), rect)).toEqual([110, 70, 130, 110]);
  });
});
