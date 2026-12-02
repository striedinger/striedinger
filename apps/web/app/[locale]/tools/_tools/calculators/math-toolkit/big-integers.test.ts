import { describe, expect, it } from "vitest";

import {
  countTrailingZeros,
  doubleFactorial,
  factorial,
  gcdAndLcm,
  parseBigInt,
  parseBigIntList,
} from "./big-integers";

describe("parsing", function () {
  it("accepts grouped digits and signs", function () {
    expect(parseBigInt("1,000,000")).toBe(BigInt(1_000_000));
    expect(parseBigInt(" −42 ")).toBe(-BigInt(42));
    expect(parseBigInt("4.5")).toBeNull();
    expect(parseBigIntList("12, 18 24")).toEqual([BigInt(12), BigInt(18), BigInt(24)]);
    expect(parseBigIntList("12, x")).toBeNull();
  });
});

describe("gcdAndLcm", function () {
  it("reduces a list", function () {
    expect(gcdAndLcm([BigInt(12), BigInt(18), BigInt(24)])).toEqual({
      gcd: BigInt(6),
      lcm: BigInt(72),
    });
    expect(gcdAndLcm([-BigInt(4), BigInt(6)])).toEqual({ gcd: BigInt(2), lcm: BigInt(12) });
    expect(gcdAndLcm([BigInt(0), BigInt(5)])).toEqual({ gcd: BigInt(5), lcm: BigInt(0) });
    expect(gcdAndLcm([BigInt(2) ** BigInt(64), BigInt(2) ** BigInt(70) * BigInt(3)]).gcd).toBe(
      BigInt(2) ** BigInt(64),
    );
  });
});

describe("factorials", function () {
  it("computes exact factorials", function () {
    expect(factorial(0)).toBe(BigInt(1));
    expect(factorial(20)).toBe(BigInt("2432902008176640000"));
    const big = factorial(5000).toString();
    expect(big).toHaveLength(16_326);
    expect(countTrailingZeros(big)).toBe(1249);
  });

  it("computes double factorials", function () {
    expect(doubleFactorial(9)).toBe(BigInt(945));
    expect(doubleFactorial(10)).toBe(BigInt(3840));
    expect(doubleFactorial(0)).toBe(BigInt(1));
  });
});
