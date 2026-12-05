import { describe, expect, it } from "vitest";

import { formatFluidClamp, getFluidLine, getFluidSizeAt, type FluidSizeInput } from "./fluid-size";

const input: FluidSizeInput = {
  minSize: 16,
  maxSize: 24,
  minViewport: 320,
  maxViewport: 1280,
  rootSize: 16,
  unit: "rem",
};

describe("fluid sizes", function () {
  it("finds the line between the two sizes", function () {
    const { slope, intercept } = getFluidLine(input);
    expect(slope).toBeCloseTo(8 / 960);
    expect(intercept).toBeCloseTo(16 - (8 / 960) * 320);
  });

  it("writes clamp() in rem and px", function () {
    expect(formatFluidClamp(input)).toBe("clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem)");
    expect(formatFluidClamp({ ...input, unit: "px" })).toBe(
      "clamp(16px, 13.3333px + 0.8333vw, 24px)",
    );
  });

  it("orders the bounds and handles shrinking or flat sizes", function () {
    expect(formatFluidClamp({ ...input, minSize: 24, maxSize: 16 })).toMatch(
      /^clamp\(1rem, .*, 1\.5rem\)$/,
    );
    expect(formatFluidClamp({ ...input, maxSize: 16 })).toBe("1rem");
    expect(
      formatFluidClamp({ ...input, minSize: 0, maxSize: 96, minViewport: 0, maxViewport: 960 }),
    ).toBe("clamp(0rem, 10vw, 6rem)");
  });

  it("resolves the size at a viewport like the browser", function () {
    expect(getFluidSizeAt(input, 200)).toBe(16);
    expect(getFluidSizeAt(input, 800)).toBeCloseTo(20);
    expect(getFluidSizeAt(input, 2000)).toBe(24);
  });
});
