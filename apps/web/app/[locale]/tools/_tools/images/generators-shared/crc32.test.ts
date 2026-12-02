import { describe, expect, it } from "vitest";

import { crc32 } from "./crc32";

describe("crc32", function () {
  it("matches the standard check value", function () {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcb_f4_39_26);
  });

  it("checksums the PNG IEND chunk type", function () {
    expect(crc32(new TextEncoder().encode("IEND"))).toBe(0xae_42_60_82);
  });
});
