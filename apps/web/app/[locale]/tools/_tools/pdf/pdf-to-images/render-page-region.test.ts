import { describe, expect, it } from "vitest";

import { normalizeRegion } from "./render-page-region";

describe("normalizeRegion", function () {
  it("orders corners dragged in any direction and clamps to the page", function () {
    const region = normalizeRegion(0.8, 0.9, 0.2, 0.4);
    expect(region).toMatchObject({ height: 0.5, x: 0.2, y: 0.4 });
    expect(region.width).toBeCloseTo(0.6);
    expect(normalizeRegion(-0.5, 0.5, 0.5, 1.5)).toEqual({ height: 0.5, width: 0.5, x: 0, y: 0.5 });
  });
});
