import { describe, expect, it } from "vitest";

import { placeImage } from "./image-placement";

describe("placeImage", function () {
  it("covers the frame and crops around the focus", function () {
    expect(placeImage(2000, 1000, 1000, 1000, "cover")).toEqual({
      x: -500,
      y: 0,
      width: 2000,
      height: 1000,
    });
    expect(placeImage(2000, 1000, 1000, 1000, "cover", 0).x).toBe(-0);
    expect(placeImage(2000, 1000, 1000, 1000, "cover", 1).x).toBe(-1000);
  });

  it("contains the whole image and centers it", function () {
    expect(placeImage(2000, 1000, 1000, 1000, "contain")).toEqual({
      x: 0,
      y: 250,
      width: 1000,
      height: 500,
    });
  });

  it("zooms in from the fitted size", function () {
    expect(placeImage(1000, 1000, 500, 500, "cover", 0.5, 0.5, 2)).toEqual({
      x: -250,
      y: -250,
      width: 1000,
      height: 1000,
    });
  });
});
