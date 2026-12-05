import { describe, expect, it } from "vitest";

import { matchPaperSize, pointsToInches, pointsToMillimeters } from "./paper-sizes";

describe("matchPaperSize", function () {
  it("matches sizes as PDF writers round them", function () {
    expect(matchPaperSize(595, 842)?.name).toBe("A4");
    expect(matchPaperSize(595.28, 841.89)?.name).toBe("A4");
    expect(matchPaperSize(612, 792)?.name).toBe("Letter");
    expect(matchPaperSize(612, 1008)?.name).toBe("Legal");
  });

  it("matches landscape pages", function () {
    expect(matchPaperSize(1191, 842)?.name).toBe("A3");
    expect(matchPaperSize(1224, 792)?.name).toBe("Tabloid");
  });

  it("leaves custom sizes unnamed", function () {
    expect(matchPaperSize(600, 800)).toBeUndefined();
    expect(matchPaperSize(1920, 1080)).toBeUndefined();
  });
});

describe("point conversions", function () {
  it("converts points to millimeters and inches", function () {
    expect(pointsToMillimeters(72)).toBeCloseTo(25.4);
    expect(pointsToInches(612)).toBe(8.5);
  });
});
