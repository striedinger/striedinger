import { describe, expect, it } from "vitest";

import {
  findNearestCommonRatio,
  formatRatio,
  getDecimalRatio,
  getMegapixels,
  getOrientation,
  getScreenDensity,
  isValidSize,
  scaleToHeight,
  scaleToWidth,
  simplifyRatio,
} from "./aspect-ratio";

describe("simplifyRatio", () => {
  it("reduces common resolutions", () => {
    expect(formatRatio(simplifyRatio(1920, 1080))).toBe("16:9");
    expect(formatRatio(simplifyRatio(1024, 768))).toBe("4:3");
    expect(formatRatio(simplifyRatio(1920, 1200))).toBe("8:5");
    expect(formatRatio(simplifyRatio(500, 500))).toBe("1:1");
  });

  it("keeps sizes that share no factor", () => {
    expect(formatRatio(simplifyRatio(1366, 768))).toBe("683:384");
  });

  it("turns decimal sizes into whole numbers", () => {
    expect(formatRatio(simplifyRatio(2.39, 1))).toBe("239:100");
    expect(formatRatio(simplifyRatio(1.5, 1))).toBe("3:2");
  });
});

describe("ratio details", () => {
  it("gives the decimal ratio", () => {
    expect(getDecimalRatio(1920, 1080)).toBe(1.7778);
    expect(getDecimalRatio(1080, 1920)).toBe(0.5625);
  });

  it("names the orientation", () => {
    expect(getOrientation(1920, 1080)).toBe("landscape");
    expect(getOrientation(1080, 1920)).toBe("portrait");
    expect(getOrientation(10, 10)).toBe("square");
  });

  it("finds the nearest common ratio within 2%", () => {
    expect(findNearestCommonRatio(1366, 768)).toEqual({ width: 16, height: 9 });
    expect(findNearestCommonRatio(1080, 1350)).toEqual({ width: 4, height: 5 });
    expect(findNearestCommonRatio(100, 37)).toBeUndefined();
  });

  it("rejects empty or negative sizes", () => {
    expect(isValidSize(16, 9)).toBe(true);
    expect(isValidSize(0, 9)).toBe(false);
    expect(isValidSize(Number.NaN, 9)).toBe(false);
    expect(isValidSize(-1, 9)).toBe(false);
  });
});

describe("scaling", () => {
  it("keeps the ratio at a new width or height", () => {
    expect(scaleToWidth({ width: 16, height: 9 }, 1280)).toEqual({ width: 1280, height: 720 });
    expect(scaleToHeight({ width: 16, height: 9 }, 2160)).toEqual({ width: 3840, height: 2160 });
    expect(scaleToWidth({ width: 4, height: 3 }, 1000)).toEqual({ width: 1000, height: 750 });
  });
});

describe("pixels and density", () => {
  it("counts megapixels", () => {
    expect(getMegapixels(1920, 1080)).toBe(2.07);
    expect(getMegapixels(6000, 4000)).toBe(24);
  });

  it("measures a 27-inch 4K monitor", () => {
    const density = getScreenDensity(3840, 2160, 27);
    expect(density.pixelsPerInch).toBeCloseTo(163.18, 2);
    expect(density.widthInches).toBeCloseTo(23.53, 2);
    expect(density.heightInches).toBeCloseTo(13.24, 2);
    expect(density.dotPitchMillimeters).toBeCloseTo(0.1557, 4);
  });
});
