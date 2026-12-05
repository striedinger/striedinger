import { describe, expect, it } from "vitest";

import { getAppearanceTransform } from "./appearance-transform";

describe("getAppearanceTransform", function () {
  it("moves an appearance whose box matches the rectangle's size into place", function () {
    expect(
      getAppearanceTransform([0, 0, 100, 20], [1, 0, 0, 1, 0, 0], [50, 700, 150, 720]),
    ).toEqual([1, 0, 0, 1, 50, 700]);
  });

  it("stretches a box that differs from the rectangle", function () {
    expect(getAppearanceTransform([10, 10, 60, 20], [1, 0, 0, 1, 0, 0], [0, 0, 100, 20])).toEqual([
      2, 0, 0, 2, -20, -20,
    ]);
  });

  it("measures the box after the appearance's own rotation", function () {
    const transform = getAppearanceTransform([0, 0, 20, 100], [0, 1, -1, 0, 0, 0], [0, 0, 100, 20]);
    expect(transform).toEqual([1, 0, 0, 1, 100, 0]);
  });

  it("skips empty rectangles", function () {
    expect(
      getAppearanceTransform([0, 0, 10, 10], [1, 0, 0, 1, 0, 0], [5, 5, 5, 9]),
    ).toBeUndefined();
  });
});
