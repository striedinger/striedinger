import { describe, expect, it } from "vitest";

import {
  apcaContrast,
  contrastRatio,
  findNearestNamedColor,
  formatColor,
  formatHex,
  isInSrgbGamut,
  mixColors,
  oklchToRgb,
  oklchToRgbInGamut,
  parseColor,
  readableTextColor,
  relativeLuminance,
  rgbToCmyk,
  rgbToOklch,
  toPickerColor,
  type Rgba,
} from "./color";

function parse(input: string): Rgba {
  const color = parseColor(input);
  if (!color) throw new Error(`Could not parse ${input}`);
  return color;
}

const white = parse("white");
const black = parse("black");
const red = parse("red");

describe("parseColor", function () {
  it("reads hex in every length", function () {
    expect(formatHex(parse("#f00"))).toBe("#ff0000");
    expect(formatHex(parse("f80c"))).toBe("#ff8800cc");
    expect(formatHex(parse("#1E90FF"))).toBe("#1e90ff");
    expect(parse("#00000080").alpha).toBeCloseTo(0.502, 3);
  });

  it("reads named colors and transparent", function () {
    expect(formatHex(parse("RebeccaPurple"))).toBe("#663399");
    expect(parse("transparent").alpha).toBe(0);
  });

  it("reads legacy and modern rgb and hsl syntax", function () {
    expect(formatHex(parse("rgb(255, 128, 0)"))).toBe("#ff8000");
    expect(formatHex(parse("rgb(100% 50% 0% / 50%)"))).toBe("#ff800080");
    expect(formatHex(parse("rgba(0,0,255,.25)"))).toBe("#0000ff40");
    expect(formatHex(parse("hsl(120, 100%, 25%)"))).toBe("#008000");
    expect(formatHex(parse("hsl(0.5turn 100% 50%)"))).toBe("#00ffff");
    expect(formatHex(parse("hsla(240deg 100% 50% / 0.5)"))).toBe("#0000ff80");
  });

  it("reads hsv, hwb, and cmyk", function () {
    expect(formatHex(parse("hsv(0, 100%, 100%)"))).toBe("#ff0000");
    expect(formatHex(parse("hsb(240, 50%, 50%)"))).toBe("#404080");
    expect(formatHex(parse("hwb(0 0% 0%)"))).toBe("#ff0000");
    expect(formatHex(parse("hwb(0 60% 60%)"))).toBe("#808080");
    expect(formatHex(parse("cmyk(0%, 100%, 100%, 0%)"))).toBe("#ff0000");
    expect(formatHex(parse("device-cmyk(0 0 0 1)"))).toBe("#000000");
  });

  it("reads lab, lch, oklab, and oklch", function () {
    expect(formatHex(parse("lab(54.29 80.8 69.89)"))).toBe("#ff0000");
    expect(formatHex(parse("lch(54.29 106.84 40.85)"))).toBe("#ff0000");
    expect(formatHex(parse("oklab(62.8% 0.2249 0.1258)"))).toBe("#ff0000");
    expect(formatHex(parse("oklch(0.628 0.2577 29.23)"))).toBe("#ff0000");
    expect(formatHex(parse("oklch(100% 0 none)"))).toBe("#ffffff");
  });

  it("rejects invalid input", function () {
    expect(parseColor("")).toBeUndefined();
    expect(parseColor("#12345")).toBeUndefined();
    expect(parseColor("rgb(1, 2)")).toBeUndefined();
    expect(parseColor("rgb(a, b, c)")).toBeUndefined();
    expect(parseColor("notacolor")).toBeUndefined();
    expect(parseColor("foo(1 2 3)")).toBeUndefined();
  });
});

describe("formatColor", function () {
  it("writes red in every format", function () {
    expect(formatColor(red, "hex")).toBe("#ff0000");
    expect(formatColor(red, "rgb")).toBe("rgb(255, 0, 0)");
    expect(formatColor(red, "hsl")).toBe("hsl(0, 100%, 50%)");
    expect(formatColor(red, "hsv")).toBe("hsv(0, 100%, 100%)");
    expect(formatColor(red, "hwb")).toBe("hwb(0 0% 0%)");
    expect(formatColor(red, "lab")).toBe("lab(54.29 80.8 69.89)");
    expect(formatColor(red, "lch")).toBe("lch(54.29 106.84 40.86)");
    expect(formatColor(red, "oklab")).toBe("oklab(62.8% 0.2249 0.1258)");
    expect(formatColor(red, "oklch")).toBe("oklch(62.8% 0.2577 29.23)");
    expect(formatColor(red, "cmyk")).toBe("cmyk(0%, 100%, 100%, 0%)");
  });

  it("keeps alpha in every format that has it", function () {
    const translucent = parse("rgb(0 128 255 / 0.5)");
    expect(formatColor(translucent, "rgb")).toBe("rgba(0, 128, 255, 0.5)");
    expect(formatColor(translucent, "hsl")).toBe("hsla(209.9, 100%, 50%, 0.5)");
    expect(formatColor(translucent, "oklch")).toMatch(/ \/ 0\.5\)$/);
  });

  it("round-trips every format back to the same color", function () {
    const color = parse("#3a7bd5");
    for (const format of ["hex", "rgb", "hsl", "hwb", "lab", "lch", "oklab", "oklch"] as const) {
      expect(formatHex(parse(formatColor(color, format)))).toBe("#3a7bd5");
    }
  });

  it("approximates CMYK without a profile", function () {
    expect(rgbToCmyk(parse("#336699"))).toEqual({
      c: expect.closeTo(0.667, 3) as number,
      m: expect.closeTo(0.333, 3) as number,
      y: 0,
      k: expect.closeTo(0.4, 3) as number,
    });
  });
});

describe("contrast", function () {
  it("computes WCAG relative luminance and ratios", function () {
    expect(relativeLuminance(white)).toBeCloseTo(1, 6);
    expect(relativeLuminance(black)).toBe(0);
    expect(contrastRatio(black, white)).toBeCloseTo(21, 6);
    expect(contrastRatio(white, white)).toBeCloseTo(1, 6);
    expect(contrastRatio(parse("#767676"), white)).toBeCloseTo(4.54, 2);
  });

  it("composites translucent text before measuring", function () {
    expect(contrastRatio(parse("rgb(0 0 0 / 0)"), white)).toBeCloseTo(1, 6);
    expect(contrastRatio(parse("rgb(0 0 0 / 0.5)"), white)).toBeLessThan(21);
  });

  it("computes APCA Lc with polarity", function () {
    expect(apcaContrast(black, white)).toBeCloseTo(106.04, 1);
    expect(apcaContrast(white, black)).toBeCloseTo(-107.88, 1);
    expect(apcaContrast(parse("#888"), parse("#fff"))).toBeCloseTo(63.06, 1);
    expect(apcaContrast(white, white)).toBe(0);
  });
});

describe("gamut mapping", function () {
  it("maps out-of-gamut OKLCH into sRGB at the same lightness", function () {
    const vivid = { l: 0.7, c: 0.4, h: 145, alpha: 1 };
    expect(isInSrgbGamut(oklchToRgb(vivid))).toBe(false);
    const mapped = oklchToRgbInGamut(vivid);
    expect(isInSrgbGamut(mapped)).toBe(true);
    const mappedOklch = rgbToOklch(mapped);
    expect(mappedOklch.l).toBeCloseTo(0.7, 1);
    expect(mappedOklch.h).toBeCloseTo(145, -1);
  });

  it("returns white and black at the lightness extremes", function () {
    expect(formatHex(oklchToRgbInGamut({ l: 1.2, c: 0.3, h: 0, alpha: 1 }))).toBe("#ffffff");
    expect(formatHex(oklchToRgbInGamut({ l: 0, c: 0.3, h: 0, alpha: 1 }))).toBe("#000000");
  });
});

describe("helpers", function () {
  it("finds the nearest named color", function () {
    expect(findNearestNamedColor(parse("#fe0101")).name).toBe("red");
    expect(findNearestNamedColor(parse("#663398")).name).toBe("rebeccapurple");
  });

  it("mixes in sRGB and OKLab", function () {
    expect(formatHex(mixColors(black, white, 0.5, "srgb"))).toBe("#808080");
    expect(formatHex(mixColors(red, parse("blue"), 0, "oklab"))).toBe("#ff0000");
    expect(formatHex(mixColors(black, white, 0.5, "oklab"))).toBe("#636363");
  });

  it("picks readable text by APCA", function () {
    expect(formatHex(readableTextColor(parse("#007aff")))).toBe("#ffffff");
    expect(formatHex(readableTextColor(parse("#ffcc00")))).toBe("#000000");
  });

  it("keeps the hue of grays in the picker", function () {
    expect(toPickerColor(parse("#808080"), 200).h).toBe(200);
    expect(toPickerColor(parse("#00f"), 0).h).toBeCloseTo(240, 6);
  });
});
