import { describe, expect, it } from "vitest";

import { planTransform, resolveRatio, type TransformOptions } from "./transform-geometry";

const baseOptions: TransformOptions = {
  anchor: "center",
  border: 0,
  customRatioHeight: 1,
  customRatioWidth: 1,
  flipHorizontal: false,
  flipVertical: false,
  ratio: "original",
  ratioFit: "crop",
  rotation: 0,
};

describe("planTransform", function () {
  it("swaps the sides when rotating a quarter turn", function () {
    const plan = planTransform(400, 300, { ...baseOptions, rotation: 90 });
    expect([plan.width, plan.height]).toEqual([300, 400]);
    expect(planTransform(400, 300, { ...baseOptions, rotation: 180 })).toMatchObject({
      width: 400,
      height: 300,
    });
  });

  it("crops a landscape image to a square around the anchor", function () {
    const centered = planTransform(400, 300, { ...baseOptions, ratio: "1:1" });
    expect(centered.source).toEqual({ x: 50, y: 0, width: 300, height: 300 });
    const left = planTransform(400, 300, { ...baseOptions, anchor: "top-left", ratio: "1:1" });
    expect(left.source.x).toBe(0);
    const right = planTransform(400, 300, { ...baseOptions, anchor: "bottom-right", ratio: "1:1" });
    expect(right.source.x).toBe(100);
  });

  it("crops after rotating, so a portrait ratio applies to the turned image", function () {
    const plan = planTransform(1600, 900, { ...baseOptions, ratio: "16:9", rotation: 90 });
    expect([plan.width, plan.height]).toEqual([900, 506]);
  });

  it("pads to a ratio instead of cropping and places the image by the anchor", function () {
    const plan = planTransform(400, 300, {
      ...baseOptions,
      anchor: "top",
      ratio: "4:5",
      ratioFit: "pad",
    });
    expect([plan.width, plan.height]).toEqual([400, 500]);
    expect(plan.target).toEqual({ x: 0, y: 0, width: 400, height: 300 });
  });

  it("adds a frame on every side, scaled for previews", function () {
    expect(planTransform(100, 100, { ...baseOptions, border: 10 })).toMatchObject({
      width: 120,
      height: 120,
      target: { x: 10, y: 10 },
    });
    expect(planTransform(50, 50, { ...baseOptions, border: 10 }, 0.5)).toMatchObject({
      width: 60,
    });
  });

  it("reads custom ratios and ignores incomplete ones", function () {
    expect(
      resolveRatio({ ...baseOptions, ratio: "custom", customRatioWidth: 21, customRatioHeight: 9 }),
    ).toBeCloseTo(21 / 9);
    expect(
      resolveRatio({ ...baseOptions, ratio: "custom", customRatioWidth: Number.NaN }),
    ).toBeNull();
  });
});
