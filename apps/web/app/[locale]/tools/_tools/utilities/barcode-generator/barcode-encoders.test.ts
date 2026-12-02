import { describe, expect, it } from "vitest";

import {
  code128Patterns,
  encodeBarcode,
  encodeCode128Values,
  getCode39CheckCharacter,
  type BarcodeFormat,
} from "./barcode-encoders";
import { renderBarcodeSvg } from "./barcode-svg";

function encode(format: BarcodeFormat, value: string, code39CheckDigit = false) {
  return encodeBarcode(format, value, { code39CheckDigit });
}

function barcodeOf(format: BarcodeFormat, value: string, code39CheckDigit = false) {
  const result = encode(format, value, code39CheckDigit);
  if (!result.ok) throw new Error(result.error);
  return result.barcode;
}

function encodedValue(format: BarcodeFormat, value: string) {
  const result = encode(format, value);
  return result.ok ? result.barcode.value : result.error;
}

describe("GS1 barcodes", function () {
  it("adds the check digit to EAN-13, EAN-8, UPC-A, and ITF-14 data", function () {
    expect(encodedValue("ean13", "400638133393")).toBe("4006381333931");
    expect(encodedValue("ean8", "9638507")).toBe("96385074");
    expect(encodedValue("upca", "03600029145")).toBe("036000291452");
    expect(encodedValue("itf14", "1540014128876")).toBe("15400141288763");
  });

  it("validates complete codes", function () {
    expect(encodedValue("ean13", "4006381333931")).toBe("4006381333931");
    expect(encodedValue("ean13", "4006381333932")).toBe("invalidCheckDigit");
    expect(encodedValue("ean13", "40063813")).toBe("invalidLength");
    expect(encodedValue("upca", "03600A291452")).toBe("digitsOnly");
  });

  it("lays out EAN-13 modules with guards and first-digit parity", function () {
    const { modules } = barcodeOf("ean13", "4006381333931");
    expect(modules).toHaveLength(95);
    expect(modules.slice(0, 10)).toBe("1010001101");
    expect(modules.slice(45, 50)).toBe("01010");
    expect(modules.slice(-10)).toBe("1100110101");
  });

  it("encodes UPC-A as the EAN-13 bars with a leading zero", function () {
    expect(barcodeOf("upca", "036000291452").modules).toBe(
      barcodeOf("ean13", "0036000291452").modules,
    );
  });

  it("encodes ITF-14 with interleaved digit pairs", function () {
    const { modules } = barcodeOf("itf14", "15400141288763");
    expect(modules.startsWith("1010")).toBe(true);
    expect(modules.endsWith("11101")).toBe(true);
  });
});

describe("Code 128", function () {
  it("has an 11-module pattern for every symbol", function () {
    const symbols = code128Patterns.slice(0, 106);
    expect(new Set(symbols).size).toBe(106);
    for (const pattern of symbols) {
      expect(
        Array.from(pattern).reduce(function addWidth(sum, width) {
          return sum + Number(width);
        }, 0),
      ).toBe(11);
    }
  });

  it("uses set C for digit pairs and computes the checksum", function () {
    expect(encodeCode128Values("123456")).toEqual([105, 12, 34, 56, 44]);
    expect(encodeCode128Values("PJJ123C")).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55]);
  });

  it("switches to set C for a long digit run and to set A for control characters", function () {
    expect(encodeCode128Values("AB12345678")?.slice(0, 8)).toEqual([
      104, 33, 34, 99, 12, 34, 56, 78,
    ]);
    expect(encodeCode128Values("a\tb")?.slice(0, 5)).toEqual([104, 65, 101, 73, 100]);
    expect(encodeCode128Values("é")).toBeUndefined();
  });

  it("produces 11 modules per symbol plus the 13-module stop", function () {
    expect(barcodeOf("code128", "Hello").modules).toHaveLength(11 * 7 + 13);
  });
});

describe("Code 39", function () {
  it("computes the modulo 43 check character and rejects lowercase-only symbols", function () {
    expect(getCode39CheckCharacter("CODE39")).toBe("W");
    expect(encodedValue("code39", "code39")).toBe("CODE39");
    expect(barcodeOf("code39", "CODE39", true).value).toBe("CODE39W");
    expect(encodedValue("code39", "a_b")).toBe("invalidCharacters");
  });
});

describe("renderBarcodeSvg", function () {
  it("leaves room for EAN-13's first digit outside the bars", function () {
    const { svg, width } = renderBarcodeSvg(barcodeOf("ean13", "4006381333931"), {
      background: "#ffffff",
      foreground: "#000000",
      barHeight: 80,
      margin: 10,
      moduleWidth: 2,
      showText: true,
    });
    expect(width).toBe((10 + 95 + 10) * 2);
    expect(svg).toContain(">4</text>");
  });
});
