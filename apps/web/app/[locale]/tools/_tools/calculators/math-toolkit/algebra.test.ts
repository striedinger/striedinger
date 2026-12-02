import { describe, expect, it } from "vitest";

import {
  divisionRemainders,
  exactIntegerPower,
  logarithm,
  nthRoot,
  solveQuadratic,
} from "./algebra";

describe("powers, roots, and logarithms", function () {
  it("takes exact and real roots", function () {
    expect(nthRoot(27, 3)).toBe(3);
    expect(nthRoot(-32, 5)).toBe(-2);
    expect(nthRoot(-16, 4)).toBeNaN();
    expect(nthRoot(2, 2)).toBeCloseTo(Math.SQRT2, 14);
  });

  it("raises integers exactly", function () {
    expect(exactIntegerPower(2, 100)).toBe(BigInt(2) ** BigInt(100));
    expect(exactIntegerPower(-3, 3)).toBe(-BigInt(27));
    expect(exactIntegerPower(2, -1)).toBeNull();
    expect(exactIntegerPower(10, 20_000)).toBeNull();
  });

  it("takes logarithms in any base", function () {
    expect(logarithm(8, 2)).toBe(3);
    expect(logarithm(1000, 10)).toBe(3);
    expect(logarithm(81, 3)).toBeCloseTo(4, 12);
    expect(logarithm(-1, 10)).toBeNaN();
    expect(logarithm(5, 1)).toBeNaN();
  });
});

describe("divisionRemainders", function () {
  it("distinguishes remainder, modulo, and Euclidean modulo for negatives", function () {
    expect(divisionRemainders(17, 5)).toEqual({
      truncatedQuotient: 3,
      flooredQuotient: 3,
      remainder: 2,
      modulo: 2,
      euclidean: 2,
    });
    expect(divisionRemainders(-7, 3)).toEqual({
      truncatedQuotient: -2,
      flooredQuotient: -3,
      remainder: -1,
      modulo: 2,
      euclidean: 2,
    });
    expect(divisionRemainders(7, -3)).toEqual({
      truncatedQuotient: -2,
      flooredQuotient: -3,
      remainder: 1,
      modulo: -2,
      euclidean: 1,
    });
    expect(divisionRemainders(1, 0)).toBeNull();
  });
});

describe("solveQuadratic", function () {
  it("finds two real roots and the vertex", function () {
    expect(solveQuadratic(1, -3, 2)).toEqual({
      kind: "real",
      discriminant: 1,
      roots: [1, 2],
      vertex: [1.5, -0.25],
    });
  });

  it("finds a double root", function () {
    const solution = solveQuadratic(1, 2, 1);
    expect(solution).toMatchObject({ kind: "real", roots: [-1, -1] });
  });

  it("finds complex roots", function () {
    const solution = solveQuadratic(1, 2, 5);
    expect(solution).toMatchObject({ kind: "complex", real: -1, imaginary: 2, discriminant: -16 });
  });

  it("keeps precision when b² dwarfs 4ac", function () {
    const solution = solveQuadratic(1, 1e8, 1);
    expect(solution).toMatchObject({
      kind: "real",
      roots: [expect.any(Number), expect.closeTo(-1e-8, 20)],
    });
  });

  it("handles degenerate equations", function () {
    expect(solveQuadratic(0, 2, -4)).toEqual({ kind: "linear", root: 2 });
    expect(solveQuadratic(0, 0, 0)).toEqual({ kind: "all" });
    expect(solveQuadratic(0, 0, 3)).toEqual({ kind: "none" });
  });
});
