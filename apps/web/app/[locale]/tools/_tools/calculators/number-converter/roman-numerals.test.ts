import { describe, expect, it } from "vitest";

import { fromRoman, toRoman } from "./roman-numerals";

describe("Roman numerals", function () {
  it("writes standard numerals", function () {
    expect(toRoman(1)).toBe("I");
    expect(toRoman(4)).toBe("IV");
    expect(toRoman(1994)).toBe("MCMXCIV");
    expect(toRoman(3999)).toBe("MMMCMXCIX");
    expect(toRoman(0)).toBeNull();
  });

  it("writes large numbers with a vinculum", function () {
    expect(toRoman(5000)).toBe("V̅");
    expect(toRoman(4001)).toBe("I̅V̅I");
    expect(toRoman(4_000_000)).toBeNull();
  });

  it("reads only canonical numerals", function () {
    expect(fromRoman("mcmxciv")).toBe(1994);
    expect(fromRoman("MMXXVI")).toBe(2026);
    expect(fromRoman("IIII")).toBeNull();
    expect(fromRoman("VX")).toBeNull();
    expect(fromRoman("IC")).toBeNull();
    expect(fromRoman("")).toBeNull();
  });
});
