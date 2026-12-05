import { describe, expect, it } from "vitest";

import {
  findConfusablePairs,
  getVisionMatrix,
  simulateColor,
  simulatePixels,
  visionTypes,
} from "./simulate-color-vision";

describe("getVisionMatrix", function () {
  it("keeps white and neutral grays unchanged for every type and severity", function () {
    for (const type of visionTypes) {
      for (const severity of [0, 0.35, 0.6, 1]) {
        const matrix = getVisionMatrix(type, severity);
        for (let row = 0; row < 3; row += 1) {
          const sum = matrix.slice(row * 3, row * 3 + 3).reduce(function add(total, value) {
            return total + value;
          }, 0);
          expect(Math.abs(sum - 1)).toBeLessThan(0.0025);
        }
      }
    }
  });

  it("leaves colors untouched at zero severity", function () {
    expect(simulateColor([200, 40, 90], getVisionMatrix("deuteranomaly", 0))).toEqual([
      200, 40, 90,
    ]);
  });

  it("interpolates between the published steps", function () {
    const halfway = getVisionMatrix("protanomaly", 0.55);
    const lower = getVisionMatrix("protanomaly", 0.5);
    const upper = getVisionMatrix("protanomaly", 0.6);
    expect(halfway[0]).toBeCloseTo((Number(lower[0]) + Number(upper[0])) / 2, 6);
  });
});

describe("simulating colors", function () {
  it("turns everything gray without color vision", function () {
    const [red, green, blue] = simulateColor([255, 0, 0], getVisionMatrix("achromatopsia", 1));
    expect(red).toBe(green);
    expect(green).toBe(blue);
    expect(red).toBe(127);
  });

  it("matches the per-color math when simulating pixels", function () {
    const matrix = getVisionMatrix("tritanopia", 1);
    const pixels = simulatePixels(new Uint8ClampedArray([30, 144, 255, 77]), matrix);
    const expected = simulateColor([30, 144, 255], matrix);
    for (let channel = 0; channel < 3; channel += 1) {
      expect(Math.abs(Number(pixels[channel]) - Number(expected[channel]))).toBeLessThanOrEqual(1);
    }
    expect(pixels[3]).toBe(77);
  });
});

describe("findConfusablePairs", function () {
  it("flags red and green for deuteranopia but not for tritanopia", function () {
    const colors = [
      [200, 60, 40],
      [110, 130, 40],
      [0, 0, 0],
    ] as const;
    expect(findConfusablePairs(colors, "deuteranopia", 1)).toMatchObject([{ first: 0, second: 1 }]);
    expect(findConfusablePairs(colors, "tritanopia", 1)).toEqual([]);
  });
});
