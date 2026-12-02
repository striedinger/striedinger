import { describe, expect, it } from "vitest";

import { decodeUtf8Character, formatBinary, readNumericValues } from "./byte-values";
import { shannonEntropy } from "./entropy";
import { findBytes, formatBytesAs, parseHexPattern, parseOffset } from "./hex-format";

describe("byte inspector values", function () {
  it("reads integers and floats in both byte orders", function () {
    const values = Object.fromEntries(
      readNumericValues(new Uint8Array([0x00, 0x00, 0x80, 0x3f, 1, 0, 0, 0])).map(
        function pair(entry) {
          return [entry.label, entry.value];
        },
      ),
    );
    expect(values["UInt16 BE"]).toBe("0");
    expect(values["Float32 LE"]).toBe("1");
    expect(values["UInt32 BE"]).toBe("32831");
    expect(values["UInt64 LE"]).toBe("5360320512");
  });

  it("leaves out widths that run past the end", function () {
    expect(
      readNumericValues(new Uint8Array([0xff])).map(function selectLabel(entry) {
        return entry.label;
      }),
    ).toEqual(["Int8", "UInt8"]);
  });

  it("shows binary digits and multi-byte UTF-8 characters", function () {
    expect(formatBinary(0x41)).toBe("0100 0001");
    expect(decodeUtf8Character(new TextEncoder().encode("€uro"))).toBe("€");
    expect(decodeUtf8Character(new Uint8Array([0x82, 0x41]))).toBeNull();
  });
});

describe("hex helpers", function () {
  it("copies a selection as hex, a C array, or Base64", function () {
    const selection = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
    expect(formatBytesAs(selection, "hex")).toBe("DE AD BE EF");
    expect(formatBytesAs(selection, "c")).toBe(
      "unsigned char data[4] = {\n  0xDE, 0xAD, 0xBE, 0xEF\n};",
    );
    expect(formatBytesAs(selection, "base64")).toBe("3q2+7w==");
  });

  it("parses hex searches and offsets", function () {
    expect(parseHexPattern("0x89 50 4e47")).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    expect(parseHexPattern("ABC")).toBeNull();
    expect(parseOffset("0x1F")).toBe(31);
    expect(parseOffset("20h")).toBe(32);
    expect(parseOffset("1024")).toBe(1024);
    expect(parseOffset("12z")).toBeNull();
  });

  it("finds byte sequences from a starting index", function () {
    const haystack = new Uint8Array([1, 2, 3, 1, 2, 4, 1, 2, 4]);
    expect(findBytes(haystack, new Uint8Array([1, 2, 4]))).toBe(3);
    expect(findBytes(haystack, new Uint8Array([1, 2, 4]), 4)).toBe(6);
    expect(findBytes(haystack, new Uint8Array([9]))).toBe(-1);
  });

  it("measures entropy from byte counts", function () {
    expect(shannonEntropy([10, 0], 10)).toBe(0);
    expect(
      shannonEntropy(
        Uint32Array.from({ length: 256 }, function one() {
          return 1;
        }),
        256,
      ),
    ).toBe(8);
  });
});
