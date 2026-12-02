import { describe, expect, it } from "vitest";

import {
  getOrientationTransform,
  getOrientedSize,
  rotateOrientation,
  stepIndex,
  uprightOrientation,
} from "./viewer-orientation";

describe("viewer orientation", function () {
  it("swaps the sides after a quarter turn either way", function () {
    const turnedLeft = rotateOrientation(uprightOrientation, -1);
    expect(turnedLeft.quarterTurns).toBe(3);
    expect(getOrientedSize(400, 300, turnedLeft)).toEqual({ width: 300, height: 400 });
    expect(getOrientedSize(400, 300, rotateOrientation(turnedLeft, -1))).toEqual({
      width: 400,
      height: 300,
    });
  });

  it("mirrors after rotating so flips follow the screen", function () {
    expect(
      getOrientationTransform({ flipHorizontal: true, flipVertical: false, quarterTurns: 1 }),
    ).toBe("scale(-1, 1) rotate(90deg)");
  });

  it("wraps around the ends of the list", function () {
    expect(stepIndex(0, -1, 5)).toBe(4);
    expect(stepIndex(4, 1, 5)).toBe(0);
    expect(stepIndex(2, 1, 5)).toBe(3);
  });
});
