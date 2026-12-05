import { describe, expect, it } from "vitest";

import {
  defaultRedactSettings,
  getProcessingArea,
  getRedactStep,
  getShapeBounds,
  isUsableShape,
} from "./redact-regions";

const image = { width: 1000, height: 800 };

describe("redact regions", function () {
  it("measures a brush stroke including half its width", function () {
    expect(
      getShapeBounds({
        kind: "brush",
        size: 20,
        points: [
          { x: 100, y: 50 },
          { x: 300, y: 120 },
        ],
      }),
    ).toEqual({ x: 90, y: 40, width: 220, height: 90 });
  });

  it("scales the processing area, adds room for blur, and clips it to the canvas", function () {
    const shape = { kind: "rect" as const, rect: { x: 10, y: 10, width: 100, height: 50 } };
    const pixelated = getProcessingArea(
      { id: "a", settings: defaultRedactSettings, shape },
      image,
      0.5,
      { width: 500, height: 400 },
    );
    expect(pixelated).toEqual({ x: 5, y: 5, width: 50, height: 25 });
    const blurred = getProcessingArea(
      { id: "b", settings: { ...defaultRedactSettings, style: "blur" }, shape },
      image,
      0.5,
      { width: 500, height: 400 },
    );
    expect(blurred.x).toBe(0);
    expect(blurred.width).toBeGreaterThan(50);
  });

  it("chooses the pixel step for each style", function () {
    expect(getRedactStep({ ...defaultRedactSettings, style: "fill" }, image)).toBeNull();
    expect(getRedactStep({ ...defaultRedactSettings, style: "blur" }, image)).toMatchObject({
      effect: "blur",
    });
    expect(getRedactStep({ ...defaultRedactSettings, blockSize: 5 }, image)).toEqual({
      kind: "effect",
      effect: "pixelate",
      values: { pixelSize: 40 },
    });
  });

  it("ignores taps that draw a box too small to matter", function () {
    expect(isUsableShape({ kind: "rect", rect: { x: 0, y: 0, width: 1, height: 1 } }, image)).toBe(
      false,
    );
    expect(
      isUsableShape({ kind: "rect", rect: { x: 0, y: 0, width: 40, height: 20 } }, image),
    ).toBe(true);
  });
});
