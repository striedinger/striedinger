import { describe, expect, it } from "vitest";

import {
  addFractions,
  approximateFraction,
  divideFractions,
  formatFraction,
  formatMixedNumber,
  multiplyFractions,
  parseDecimal,
  parseFraction,
  subtractFractions,
  toRepeatingDecimal,
  type Fraction,
} from "./fractions";

function fraction(text: string): Fraction {
  const parsed = parseFraction(text);
  if (!parsed) throw new Error(`Invalid fraction ${text}`);
  return parsed;
}

function show(value: Fraction | null) {
  return value ? formatFraction(value) : null;
}

describe("parseFraction", function () {
  it("reads fractions, mixed numbers, integers, and decimals in lowest terms", function () {
    expect(show(parseFraction("6/8"))).toBe("3/4");
    expect(show(parseFraction("-1 1/2"))).toBe("-3/2");
    expect(show(parseFraction("3/-6"))).toBe("-1/2");
    expect(show(parseFraction("0.75"))).toBe("3/4");
    expect(show(parseFraction("1.5/2"))).toBe("3/4");
    expect(show(parseFraction("7"))).toBe("7");
    expect(parseFraction("1/0")).toBeNull();
    expect(parseFraction("abc")).toBeNull();
  });

  it("reads repeating decimals", function () {
    expect(show(parseDecimal("0.(3)"))).toBe("1/3");
    expect(show(parseDecimal("0.1(6)"))).toBe("1/6");
    expect(show(parseDecimal("1.(142857)"))).toBe("8/7");
  });
});

describe("fraction arithmetic", function () {
  it("adds, subtracts, multiplies, and divides exactly", function () {
    expect(show(addFractions(fraction("1/3"), fraction("1/6")))).toBe("1/2");
    expect(show(subtractFractions(fraction("1/4"), fraction("3/4")))).toBe("-1/2");
    expect(show(multiplyFractions(fraction("2/3"), fraction("9/4")))).toBe("3/2");
    expect(show(divideFractions(fraction("1/2"), fraction("1/4")))).toBe("2");
    expect(divideFractions(fraction("1/2"), fraction("0"))).toBeNull();
  });

  it("writes mixed numbers and repeating decimals", function () {
    expect(formatMixedNumber(fraction("-7/2"))).toBe("-3 1/2");
    expect(formatMixedNumber(fraction("2/3"))).toBe("2/3");
    expect(toRepeatingDecimal(fraction("1/6"))).toBe("0.1(6)");
    expect(toRepeatingDecimal(fraction("-22/7"))).toBe("-3.(142857)");
    expect(toRepeatingDecimal(fraction("3/8"))).toBe("0.375");
  });

  it("approximates decimals with small denominators", function () {
    expect(show(approximateFraction(Math.PI, 1000))).toBe("355/113");
    expect(show(approximateFraction(0.333_333, 100))).toBe("1/3");
    expect(show(approximateFraction(-0.5, 10))).toBe("-1/2");
  });
});
