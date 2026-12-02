import { describe, expect, it } from "vitest";

import {
  formatInBase,
  fromText,
  groupDigits,
  parseInBase,
  toAsciiText,
  toTwosComplement,
} from "./base-convert";

describe("parseInBase", function () {
  it("reads prefixes, separators, and signs", function () {
    expect(parseInBase("0xFF", 16)).toBe(BigInt(255));
    expect(parseInBase("1010 1010", 2)).toBe(BigInt(170));
    expect(parseInBase("-0o17", 8)).toBe(-BigInt(15));
    expect(parseInBase("1_000_000", 10)).toBe(BigInt(1_000_000));
    expect(parseInBase("zz", 36)).toBe(BigInt(1295));
  });

  it("rejects digits outside the base", function () {
    expect(parseInBase("102", 2)).toBeUndefined();
    expect(parseInBase("g", 16)).toBeUndefined();
    expect(parseInBase("", 10)).toBeUndefined();
  });

  it("keeps precision beyond 64 bits", function () {
    expect(parseInBase("123456789012345678901234567890", 10)?.toString(16)).toBe(
      "18ee90ff6c373e0ee4e3f0ad2",
    );
    expect(formatInBase(BigInt(255), 16, true)).toBe("FF");
  });
});

describe("groupDigits", function () {
  it("groups from the right and keeps the sign", function () {
    expect(groupDigits("101010", 4)).toBe("10 1010");
    expect(groupDigits("-ffff", 2)).toBe("-ff ff");
  });
});

describe("toTwosComplement", function () {
  it("stores negative values in two's complement", function () {
    expect(toTwosComplement(-BigInt(1), 8)).toEqual({
      binary: "11111111",
      hex: "FF",
      signed: -BigInt(1),
      unsigned: BigInt(255),
    });
    expect(toTwosComplement(-BigInt(128), 8)?.binary).toBe("10000000");
  });

  it("reads the top bit as the sign of unsigned values", function () {
    expect(toTwosComplement(BigInt(200), 8)?.signed).toBe(-BigInt(56));
  });

  it("rejects values that do not fit", function () {
    expect(toTwosComplement(BigInt(256), 8)).toBeUndefined();
    expect(toTwosComplement(-BigInt(129), 8)).toBeUndefined();
    expect(toTwosComplement(BigInt(2) ** BigInt(64) - BigInt(1), 64)?.signed).toBe(-BigInt(1));
  });
});

describe("ASCII interpretation", function () {
  it("round-trips text through its bytes", function () {
    expect(fromText("Hi")).toBe(BigInt(0x48_69));
    expect(toAsciiText(BigInt(0x48_69))).toBe("Hi");
    expect(toAsciiText(BigInt(0x01_41))).toBe("·A");
  });
});
