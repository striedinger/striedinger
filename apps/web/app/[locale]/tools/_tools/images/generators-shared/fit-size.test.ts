import { describe, expect, it } from "vitest";

import { fitWithin, placeInBox } from "./fit-size";

describe("fitWithin", function () {
  it("scales down to the tighter edge and never enlarges", function () {
    expect(fitWithin(4000, 3000, 800, 800)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(100, 50, 800, 800)).toEqual({ width: 100, height: 50 });
  });
});

describe("placeInBox", function () {
  it("letterboxes when containing and crops when covering", function () {
    expect(placeInBox(200, 100, 100, 100, "contain")).toEqual({
      x: 0,
      y: 25,
      width: 100,
      height: 50,
    });
    expect(placeInBox(200, 100, 100, 100, "cover")).toEqual({
      x: -50,
      y: 0,
      width: 200,
      height: 100,
    });
  });
});
