import { describe, expect, it } from "vitest";

import {
  deltaE2000,
  formatHexColor,
  formatHslColor,
  formatRgbColor,
  linearToSrgb,
  parseHexColor,
  rgbToLab,
  srgbToLinear,
} from "./color-math";

describe("hex colors", function () {
  it("reads short, long, and alpha forms", function () {
    expect(parseHexColor("#f80")).toEqual([255, 136, 0]);
    expect(parseHexColor("1E90FF")).toEqual([30, 144, 255]);
    expect(parseHexColor("#11223344")).toEqual([17, 34, 51]);
    expect(parseHexColor("#12345")).toBeUndefined();
    expect(parseHexColor("orange")).toBeUndefined();
  });

  it("formats colors for CSS", function () {
    expect(formatHexColor([255, 136.4, 0])).toBe("#ff8800");
    expect(formatRgbColor([30, 144, 255])).toBe("rgb(30, 144, 255)");
    expect(formatHslColor([255, 0, 0])).toBe("hsl(0, 100%, 50%)");
    expect(formatHslColor([30, 144, 255])).toBe("hsl(210, 100%, 56%)");
    expect(formatHslColor([128, 128, 128])).toBe("hsl(0, 0%, 50%)");
  });
});

describe("transfer functions", function () {
  it("round-trips sRGB through linear light", function () {
    for (const value of [0, 0.02, 0.2, 0.5, 0.9, 1]) {
      expect(linearToSrgb(srgbToLinear(value))).toBeCloseTo(value, 6);
    }
    expect(srgbToLinear(0.5)).toBeCloseTo(0.214, 3);
  });
});

describe("CIELAB and CIEDE2000", function () {
  it("converts reference colors", function () {
    const white = rgbToLab([255, 255, 255]);
    expect(white[0]).toBeCloseTo(100, 1);
    expect(white[1]).toBeCloseTo(0, 1);
    const red = rgbToLab([255, 0, 0]);
    expect(red[0]).toBeCloseTo(53.24, 1);
    expect(red[1]).toBeCloseTo(80.09, 1);
    expect(red[2]).toBeCloseTo(67.2, 1);
  });

  it("matches the Sharma test pairs", function () {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(deltaE2000([50, -1, 2], [50, 0, 0])).toBeCloseTo(2.3669, 3);
    expect(deltaE2000([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(0.9082, 3);
    expect(deltaE2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 3);
  });

  it("is zero for identical colors", function () {
    const lab = rgbToLab([12, 200, 99]);
    expect(deltaE2000(lab, lab)).toBe(0);
  });
});
