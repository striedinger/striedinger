import { describe, expect, it } from "vitest";

import { planResize, type ResizeOptions } from "./resize-geometry";

const baseOptions: ResizeOptions = {
  allowUpscale: false,
  fit: "contain",
  height: Number.NaN,
  lockAspect: true,
  lockedSide: "width",
  longestSide: 1000,
  mode: "pixels",
  percent: 50,
  width: Number.NaN,
};

describe("planResize", function () {
  it("derives the other side from the width when the aspect ratio is locked", function () {
    const plan = planResize(4000, 3000, { ...baseOptions, width: 800 });
    expect([plan.width, plan.height]).toEqual([800, 600]);
  });

  it("follows the height when the height was typed last", function () {
    const plan = planResize(4000, 3000, {
      ...baseOptions,
      height: 300,
      lockedSide: "height",
      width: 800,
    });
    expect([plan.width, plan.height]).toEqual([400, 300]);
  });

  it("stretches to exact pixels when unlocked and keeps a missing side", function () {
    expect(
      planResize(400, 300, { ...baseOptions, lockAspect: false, width: 200, height: 200 }),
    ).toMatchObject({ width: 200, height: 200 });
    expect(planResize(400, 300, { ...baseOptions, lockAspect: false, width: 100 })).toMatchObject({
      width: 100,
      height: 300,
    });
  });

  it("never enlarges unless upscaling is allowed", function () {
    expect(planResize(400, 300, { ...baseOptions, width: 800 })).toMatchObject({
      width: 400,
      height: 300,
    });
    expect(planResize(400, 300, { ...baseOptions, allowUpscale: true, width: 800 })).toMatchObject({
      width: 800,
      height: 600,
    });
  });

  it("scales by percentage and by the longest side", function () {
    expect(planResize(1001, 500, { ...baseOptions, mode: "percent" })).toMatchObject({
      width: 501,
      height: 250,
    });
    expect(planResize(500, 2000, { ...baseOptions, mode: "longest" })).toMatchObject({
      width: 250,
      height: 1000,
    });
  });

  it("pads a contained image to the box and centers it", function () {
    const plan = planResize(2000, 1000, {
      ...baseOptions,
      fit: "contain",
      height: 500,
      mode: "fit",
      width: 500,
    });
    expect([plan.width, plan.height]).toEqual([500, 500]);
    expect(plan.target).toEqual({ x: 0, y: 125, width: 500, height: 250 });
  });

  it("crops the center of a covered image", function () {
    const plan = planResize(2000, 1000, {
      ...baseOptions,
      fit: "cover",
      height: 500,
      mode: "fit",
      width: 500,
    });
    expect([plan.width, plan.height]).toEqual([500, 500]);
    expect(plan.source).toEqual({ x: 500, y: 0, width: 1000, height: 1000 });
  });

  it("scales inside the box without padding", function () {
    const plan = planResize(2000, 1000, {
      ...baseOptions,
      fit: "inside",
      height: 500,
      mode: "fit",
      width: 500,
    });
    expect([plan.width, plan.height]).toEqual([500, 250]);
  });
});
