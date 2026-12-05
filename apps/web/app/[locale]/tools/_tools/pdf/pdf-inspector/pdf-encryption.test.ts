import { describe, expect, it } from "vitest";

import { decodePdfPermissions, describePdfEncryption } from "./pdf-encryption";

describe("decodePdfPermissions", function () {
  it("reads revision 3 flags individually", function () {
    const permissions = decodePdfPermissions(-3904 + 4 + 2048, 4);
    expect(permissions.print).toBe(true);
    expect(permissions.printHighQuality).toBe(true);
    expect(permissions.copy).toBe(false);
    expect(permissions.modify).toBe(false);
    expect(permissions.fillForms).toBe(false);
  });

  it("allows everything when every flag is set", function () {
    expect(Object.values(decodePdfPermissions(-4, 4)).every(Boolean)).toBe(true);
  });

  it("derives later flags from the first four in revision 2", function () {
    const permissions = decodePdfPermissions(4 | 32, 2);
    expect(permissions.printHighQuality).toBe(true);
    expect(permissions.fillForms).toBe(true);
    expect(permissions.assemble).toBe(false);
  });
});

describe("describePdfEncryption", function () {
  it("names the cipher of each handler version", function () {
    expect(
      describePdfEncryption({
        cryptFilterMethod: undefined,
        filter: "Standard",
        keyLength: undefined,
        version: 1,
      }),
    ).toBe("RC4 40-bit");
    expect(
      describePdfEncryption({
        cryptFilterMethod: "AESV2",
        filter: "Standard",
        keyLength: 128,
        version: 4,
      }),
    ).toBe("AES-128");
    expect(
      describePdfEncryption({
        cryptFilterMethod: "AESV3",
        filter: "Standard",
        keyLength: 256,
        version: 5,
      }),
    ).toBe("AES-256");
  });
});
