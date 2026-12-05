import { describe, expect, it } from "vitest";

import { evaluateExpression, type AngleUnit } from "./expression";

function evaluate(expression: string, angleUnit: AngleUnit = "rad", answer = 0) {
  const result = evaluateExpression(expression, { angleUnit, answer });
  return result.ok ? result.value : result.error;
}

describe("evaluateExpression", function () {
  it("follows operator precedence and associativity", function () {
    expect(evaluate("2 + 3 × 4")).toBe(14);
    expect(evaluate("(2 + 3) × 4")).toBe(20);
    expect(evaluate("10 − 4 − 3")).toBe(3);
    expect(evaluate("100 ÷ 10 ÷ 5")).toBe(2);
    expect(evaluate("2^3^2")).toBe(512);
    expect(evaluate("8 / 2 * 4")).toBe(16);
  });

  it("binds unary minus looser than powers", function () {
    expect(evaluate("-2^2")).toBe(-4);
    expect(evaluate("(-2)^2")).toBe(4);
    expect(evaluate("2^-1")).toBe(0.5);
    expect(evaluate("3 - -2")).toBe(5);
    expect(evaluate("--3")).toBe(3);
  });

  it("multiplies implicitly", function () {
    expect(evaluate("2(3 + 4)")).toBe(14);
    expect(evaluate("(1 + 1)(2 + 2)")).toBe(8);
    expect(evaluate("2π")).toBeCloseTo(2 * Math.PI, 12);
    expect(evaluate("3√4")).toBe(6);
    expect(evaluate("2 sin(90)", "deg")).toBe(2);
  });

  it("evaluates functions and constants", function () {
    expect(evaluate("sqrt(16)")).toBe(4);
    expect(evaluate("√16")).toBe(4);
    expect(evaluate("cbrt(-27)")).toBe(-3);
    expect(evaluate("ln(e)")).toBe(1);
    expect(evaluate("log(1000)")).toBe(3);
    expect(evaluate("log2(1024)")).toBe(10);
    expect(evaluate("abs(-7.5)")).toBe(7.5);
    expect(evaluate("exp(0)")).toBe(1);
    expect(evaluate("sinh(0) + cosh(0) + tanh(0)")).toBe(1);
    expect(evaluate("asinh(0) + atanh(0)")).toBe(0);
    expect(evaluate("pi")).toBeCloseTo(Math.PI, 14);
  });

  it("uses degrees or radians for trigonometry", function () {
    expect(evaluate("sin(30)", "deg")).toBe(0.5);
    expect(evaluate("cos(60)", "deg")).toBe(0.5);
    expect(evaluate("sin(180)", "deg")).toBe(0);
    expect(evaluate("cos(90)", "deg")).toBe(0);
    expect(evaluate("tan(45)", "deg")).toBe(1);
    expect(evaluate("tan(90)", "deg")).toBe("math");
    expect(evaluate("sin(π)", "rad")).toBe(0);
    expect(evaluate("asin(1)", "deg")).toBe(90);
    expect(evaluate("acos(0)", "rad")).toBeCloseTo(Math.PI / 2, 14);
    expect(evaluate("atan(1)", "deg")).toBe(45);
  });

  it("computes factorials, including non-integers through gamma", function () {
    expect(evaluate("5!")).toBe(120);
    expect(evaluate("0!")).toBe(1);
    expect(evaluate("3!!")).toBe(720);
    expect(evaluate("2^3!")).toBe(64);
    expect(evaluate("0.5!")).toBeCloseTo(Math.sqrt(Math.PI) / 2, 12);
    expect(evaluate("(-1)!")).toBe("math");
    expect(evaluate("171!")).toBe("math");
  });

  it("treats percentages like a handheld calculator", function () {
    expect(evaluate("50%")).toBe(0.5);
    expect(evaluate("200 × 10%")).toBe(20);
    expect(evaluate("200 + 10%")).toBe(220);
    expect(evaluate("200 − 10%")).toBe(180);
  });

  it("takes the floored modulo", function () {
    expect(evaluate("17 mod 5")).toBe(2);
    expect(evaluate("-7 mod 3")).toBe(2);
    expect(evaluate("2 + 7 mod 4")).toBe(5);
    expect(evaluate("5 mod 0")).toBe("math");
  });

  it("reads Ans and scientific notation", function () {
    expect(evaluate("Ans × 2", "rad", 21)).toBe(42);
    expect(evaluate("1.5E3 + 1")).toBe(1501);
    expect(evaluate("2E-2")).toBe(0.02);
  });

  it("removes floating-point noise", function () {
    expect(evaluate("0.1 + 0.2")).toBe(0.3);
    expect(evaluate("1.1 × 3")).toBe(3.3);
  });

  it("closes trailing parentheses but rejects malformed input", function () {
    expect(evaluate("2 × (3 + 4")).toBe(14);
    expect(evaluate("")).toBe("syntax");
    expect(evaluate("2 +")).toBe("syntax");
    expect(evaluate("3 4)")).toBe("syntax");
    expect(evaluate("*2")).toBe("syntax");
    expect(evaluate("foo(2)")).toBe("syntax");
    expect(evaluate("2 $ 3")).toBe("syntax");
  });

  it("reports math errors for undefined results", function () {
    expect(evaluate("1 ÷ 0")).toBe("math");
    expect(evaluate("sqrt(-1)")).toBe("math");
    expect(evaluate("ln(0)")).toBe("math");
    expect(evaluate("asin(2)")).toBe("math");
    expect(evaluate("10^400")).toBe("math");
  });
});
