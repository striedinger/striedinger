import { describe, expect, it } from "vitest";

import {
  applyPercent,
  percentChange,
  percentDifference,
  percentOf,
  reversePercent,
  whatPercent,
} from "./percentage";

describe("percentage calculations", function () {
  it("finds a percent of a value and what percent a part is", function () {
    expect(percentOf(15, 80)).toBe(12);
    expect(whatPercent(12, 80)).toBe(15);
    expect(whatPercent(1, 0)).toBeNaN();
  });

  it("measures change relative to the starting value", function () {
    expect(percentChange(50, 75)).toBe(50);
    expect(percentChange(75, 50)).toBeCloseTo(-33.333_333, 5);
    expect(percentChange(-50, -25)).toBe(50);
    expect(percentChange(0, 10)).toBeNaN();
  });

  it("measures symmetric difference against the mean", function () {
    expect(percentDifference(10, 20)).toBeCloseTo(66.666_667, 5);
    expect(percentDifference(20, 10)).toBeCloseTo(66.666_667, 5);
    expect(percentDifference(0, 0)).toBe(0);
  });

  it("adds, subtracts, and reverses percentages", function () {
    expect(applyPercent(200, 15, "increase")).toBeCloseTo(230, 10);
    expect(applyPercent(200, 15, "decrease")).toBeCloseTo(170, 10);
    expect(reversePercent(230, 15, "increase")).toBeCloseTo(200, 10);
    expect(reversePercent(80, 20, "decrease")).toBeCloseTo(100, 10);
    expect(reversePercent(0, 100, "decrease")).toBeNaN();
  });
});
