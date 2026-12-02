import { describe, expect, it } from "vitest";

import {
  convertLength,
  getEffectiveDpi,
  getPaperSize,
  getPrintQuality,
  lengthToPixels,
  pixelsToLength,
} from "./dpi";

describe("convertLength", () => {
  it("converts between inches, centimeters, and millimeters", () => {
    expect(convertLength(1, "in", "mm")).toBe(25.4);
    expect(convertLength(1, "in", "cm")).toBeCloseTo(2.54, 10);
    expect(convertLength(210, "mm", "in")).toBeCloseTo(8.2677, 4);
    expect(convertLength(5, "cm", "mm")).toBe(50);
  });
});

describe("pixelsToLength", () => {
  it("gives the print size of an image at 300 and 150 DPI", () => {
    expect(pixelsToLength(3000, 300, "in")).toBe(10);
    expect(pixelsToLength(3000, 150, "in")).toBe(20);
    expect(pixelsToLength(3000, 300, "cm")).toBeCloseTo(25.4, 10);
  });

  it("treats 96 pixels as one CSS inch", () => {
    expect(pixelsToLength(96, 96, "mm")).toBe(25.4);
  });
});

describe("lengthToPixels", () => {
  it("gives the pixels needed for A4 and Letter at 300 DPI", () => {
    expect(lengthToPixels(210, "mm", 300)).toBe(2480);
    expect(lengthToPixels(297, "mm", 300)).toBe(3508);
    expect(lengthToPixels(8.5, "in", 300)).toBe(2550);
    expect(lengthToPixels(11, "in", 300)).toBe(3300);
  });

  it("rounds to the nearest pixel", () => {
    expect(lengthToPixels(2.54, "cm", 300)).toBe(300);
    expect(lengthToPixels(1, "mm", 300)).toBe(12);
  });
});

describe("getEffectiveDpi", () => {
  it("uses the tighter side when the image fills the paper", () => {
    expect(getEffectiveDpi(2550, 3300, 8.5, 11, "in")).toBeCloseTo(300, 6);
    expect(getEffectiveDpi(1200, 1800, 4, 6, "in")).toBeCloseTo(300, 6);
    expect(getEffectiveDpi(1200, 1200, 4, 6, "in")).toBeCloseTo(200, 6);
  });

  it("turns the paper to match the image", () => {
    expect(getEffectiveDpi(3300, 2550, 8.5, 11, "in")).toBeCloseTo(300, 6);
  });
});

describe("getPrintQuality", () => {
  it("rates resolutions", () => {
    expect(getPrintQuality(300)).toBe("excellent");
    expect(getPrintQuality(240)).toBe("good");
    expect(getPrintQuality(150)).toBe("fair");
    expect(getPrintQuality(72)).toBe("poor");
  });
});

describe("getPaperSize", () => {
  it("finds paper by id", () => {
    expect(getPaperSize("a4")).toMatchObject({ width: 210, height: 297, unit: "mm" });
    expect(getPaperSize("letter")).toMatchObject({ width: 8.5, height: 11, unit: "in" });
  });
});
