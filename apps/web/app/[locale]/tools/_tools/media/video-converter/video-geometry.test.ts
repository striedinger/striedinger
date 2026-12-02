import { describe, expect, it } from "vitest";

import { computeCrop, computeOutputSize, rotateSize } from "./video-geometry";

const fullHd = { height: 1080, width: 1920 };
const noCustom = { height: 0, width: 0 };

describe("computeCrop", function () {
  it("keeps the whole frame for the original aspect", function () {
    expect(computeCrop(fullHd, "original", noCustom)).toBeNull();
  });

  it("centers the largest square in a landscape frame", function () {
    expect(computeCrop(fullHd, "1:1", noCustom)).toEqual({
      height: 1080,
      left: 420,
      top: 0,
      width: 1080,
    });
  });

  it("fits a vertical 9:16 crop with even dimensions and honors the position", function () {
    expect(computeCrop(fullHd, "9:16", noCustom, 0, 0.5)).toEqual({
      height: 1080,
      left: 0,
      top: 0,
      width: 608,
    });
  });

  it("crops a portrait frame to 16:9 across its full width", function () {
    expect(computeCrop({ height: 1920, width: 1080 }, "16:9", noCustom)).toEqual({
      height: 608,
      left: 0,
      top: 656,
      width: 1080,
    });
  });

  it("uses a custom ratio", function () {
    expect(computeCrop(fullHd, "custom", { height: 3, width: 4 })).toMatchObject({
      height: 1080,
      width: 1440,
    });
  });
});

describe("computeOutputSize", function () {
  it("swaps sides for quarter turns", function () {
    expect(rotateSize(fullHd, 90)).toEqual({ height: 1920, width: 1080 });
  });

  it("sets the shorter side for presets without enlarging", function () {
    expect(computeOutputSize(fullHd, "720")).toEqual({ height: 720, width: 1280 });
    expect(computeOutputSize({ height: 480, width: 640 }, "1080")).toEqual({
      height: 480,
      width: 640,
    });
  });

  it("scales both sides and keeps them even", function () {
    expect(computeOutputSize({ height: 1080, width: 1920 }, "scale", 0.33)).toEqual({
      height: 356,
      width: 634,
    });
  });
});
