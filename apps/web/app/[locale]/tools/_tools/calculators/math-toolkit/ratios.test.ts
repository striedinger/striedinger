import { describe, expect, it } from "vitest";

import { simplifyRatio, solveProportion } from "./ratios";

describe("simplifyRatio", function () {
  it("reduces whole and decimal ratios", function () {
    expect(simplifyRatio("1920:1080")).toEqual([BigInt(16), BigInt(9)]);
    expect(simplifyRatio("1.5 : 2.25")).toEqual([BigInt(2), BigInt(3)]);
    expect(simplifyRatio("10:20:30")).toEqual([BigInt(1), BigInt(2), BigInt(3)]);
    expect(simplifyRatio("4")).toBeNull();
    expect(simplifyRatio("0:0")).toBeNull();
    expect(simplifyRatio("a:b")).toBeNull();
  });
});

describe("solveProportion", function () {
  it("solves a:b = c:x", function () {
    expect(solveProportion(2, 3, 10)).toBe(15);
    expect(solveProportion(0, 3, 10)).toBeNaN();
  });
});
