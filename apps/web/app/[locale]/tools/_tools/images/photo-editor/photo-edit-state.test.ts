import { describe, expect, it } from "vitest";

import {
  buildLookSteps,
  createCropForAspect,
  flipPhoto,
  getCropAspect,
  getCropRect,
  initialGeometry,
  initialLook,
  rotateQuarter,
} from "./photo-edit-state";

const source = { width: 600, height: 400 };

describe("photo geometry", function () {
  it("reads crop presets, matching the original against the turned frame", function () {
    expect(getCropAspect("free", source)).toBeNull();
    expect(getCropAspect("16:9", source)).toBeCloseTo(16 / 9);
    expect(getCropAspect("original", { width: 400, height: 600 })).toBeCloseTo(2 / 3);
  });

  it("uses the whole turned frame until a crop is made", function () {
    const turned = rotateQuarter(initialGeometry, 1);
    expect(turned.quarterTurns).toBe(1);
    expect(getCropRect(source, turned)).toEqual({ x: 0, y: 0, width: 400, height: 600 });
    expect(rotateQuarter(initialGeometry, -1).quarterTurns).toBe(3);
  });

  it("starts a centered square crop and drops it when turning", function () {
    const crop = createCropForAspect(source, initialGeometry, "1:1");
    expect(crop).toEqual({ x: 100, y: 0, width: 400, height: 400 });
    expect(rotateQuarter({ ...initialGeometry, crop }, 1).crop).toBeNull();
  });

  it("mirrors the crop with the photo so the same subject stays framed", function () {
    const geometry = { ...initialGeometry, crop: { x: 50, y: 20, width: 100, height: 80 } };
    const flippedX = flipPhoto(source, geometry, "x");
    expect(flippedX.flipX).toBe(true);
    expect(flippedX.crop).toEqual({ x: 450, y: 20, width: 100, height: 80 });
    const flippedY = flipPhoto(source, geometry, "y");
    expect(flippedY.crop).toEqual({ x: 50, y: 300, width: 100, height: 80 });
  });
});

describe("look steps", function () {
  it("does no pixel work for an unedited photo", function () {
    expect(buildLookSteps(initialLook)).toEqual([]);
  });

  it("applies adjustments, then the filter, sharpening, and vignette", function () {
    const steps = buildLookSteps({
      adjustments: { ...initialLook.adjustments, exposure: 10 },
      filter: "noir",
      filterIntensity: 50,
      sharpness: 20,
      vignette: 30,
    });
    expect(steps).toMatchObject([
      { kind: "adjust" },
      { effect: "noir" },
      { effect: "sharpen" },
      { effect: "vignette" },
    ]);
  });
});
