import { describe, expect, it } from "vitest";

import { checkFluidAccessibility } from "./fluid-accessibility";

describe("checkFluidAccessibility", function () {
  it("passes rem sizes within 2.5×", function () {
    expect(checkFluidAccessibility({ minSize: 16, maxSize: 40, unit: "rem" })).toEqual({
      followsFontSettings: true,
      ratio: 2.5,
      zoomsTo200Percent: true,
    });
  });

  it("flags wide ranges and px units", function () {
    const result = checkFluidAccessibility({ minSize: 12, maxSize: 64, unit: "px" });
    expect(result.followsFontSettings).toBe(false);
    expect(result.zoomsTo200Percent).toBe(false);
  });

  it("treats a zero minimum as failing zoom", function () {
    expect(
      checkFluidAccessibility({ minSize: 0, maxSize: 10, unit: "rem" }).zoomsTo200Percent,
    ).toBe(false);
  });
});
