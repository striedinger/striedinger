import { describe, expect, it } from "vitest";

import { getSafeScale } from "./render-page-images";

describe("getSafeScale", function () {
  it("converts DPI to a render scale", function () {
    expect(getSafeScale(612, 792, 144)).toBe(2);
  });

  it("shrinks huge pages to fit canvas limits", function () {
    const scale = getSafeScale(14_400, 14_400, 600);
    expect(14_400 * scale).toBeLessThanOrEqual(16_384);
  });
});
