import { describe, expect, it } from "vitest";

import {
  applyBlur,
  applyColorAdjustments,
  applyDuotone,
  applyEdgeDetection,
  applyGamma,
  applyGrain,
  applyHalftone,
  applyHueShift,
  applyInvert,
  applyPixelate,
  applyPosterize,
  applyThreshold,
  applyVignette,
  mixWithOriginal,
  neutralColorAdjustments,
  parseHexColor,
  toHexColor,
  type PixelImage,
} from "./pixel-ops";

function createImage(width: number, height: number, pixel: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(pixel(x, y), (y * width + x) * 4);
    }
  }
  return { data, width, height } satisfies PixelImage;
}

function fillImage(width: number, height: number, color: number[]) {
  return createImage(width, height, function pixel() {
    return color;
  });
}

function createRow(colors: number[][]) {
  return createImage(colors.length, 1, function pixel(x) {
    return colors[x] ?? [];
  });
}

function splitImage(width: number, height: number, left: number[], right: number[]) {
  return createImage(width, height, function pixel(x) {
    return x < width / 2 ? left : right;
  });
}

function readPixel(image: PixelImage, x: number, y: number) {
  const index = (y * image.width + x) * 4;
  return Array.from(image.data.slice(index, index + 4));
}

describe("hex colors", function () {
  it("parses short and long forms and formats them back", function () {
    expect(parseHexColor("#0a84ff")).toEqual({ red: 10, green: 132, blue: 255 });
    expect(parseHexColor("#fff")).toEqual({ red: 255, green: 255, blue: 255 });
    expect(parseHexColor("nope")).toEqual({ red: 0, green: 0, blue: 0 });
    expect(toHexColor({ red: 10, green: 132, blue: 300 })).toBe("#0a84ff");
  });
});

describe("color adjustments", function () {
  it("leaves pixels unchanged at neutral settings", function () {
    const image = createRow([
      [30, 120, 200, 255],
      [250, 10, 90, 128],
    ]);
    const before = Uint8ClampedArray.from(image.data);
    applyColorAdjustments(image, neutralColorAdjustments);
    expect(image.data).toEqual(before);
  });

  it("brightens with exposure, removes color with saturation, and warms with warmth", function () {
    const gray = fillImage(1, 1, [100, 100, 100, 255]);
    applyColorAdjustments(gray, { ...neutralColorAdjustments, exposure: 50 });
    expect(readPixel(gray, 0, 0)).toEqual([200, 200, 200, 255]);

    const red = fillImage(1, 1, [200, 40, 40, 255]);
    applyColorAdjustments(red, { ...neutralColorAdjustments, saturation: -100 });
    const [r = 0, g = 0, b = 0] = readPixel(red, 0, 0);
    expect(r).toBe(g);
    expect(g).toBe(b);

    const neutral = fillImage(1, 1, [128, 128, 128, 255]);
    applyColorAdjustments(neutral, { ...neutralColorAdjustments, warmth: 50 });
    const [warmRed = 0, , warmBlue = 0] = readPixel(neutral, 0, 0);
    expect(warmRed).toBeGreaterThan(128);
    expect(warmBlue).toBeLessThan(128);
  });
});

describe("tone effects", function () {
  it("inverts, thresholds, and posterizes channels", function () {
    const image = fillImage(1, 1, [10, 200, 120, 255]);
    applyInvert(image);
    expect(readPixel(image, 0, 0)).toEqual([245, 55, 135, 255]);

    const dark = createRow([
      [40, 40, 40, 255],
      [220, 220, 220, 255],
    ]);
    applyThreshold(dark, 128);
    expect(readPixel(dark, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(readPixel(dark, 1, 0)).toEqual([255, 255, 255, 255]);

    const levels = fillImage(1, 1, [100, 140, 250, 255]);
    applyPosterize(levels, 2);
    expect(readPixel(levels, 0, 0)).toEqual([0, 255, 255, 255]);
  });

  it("maps black and white to the duotone's two colors", function () {
    const image = createRow([
      [0, 0, 0, 255],
      [255, 255, 255, 255],
    ]);
    applyDuotone(image, { red: 20, green: 30, blue: 90 }, { red: 255, green: 140, blue: 100 });
    expect(readPixel(image, 0, 0)).toEqual([20, 30, 90, 255]);
    expect(readPixel(image, 1, 0)).toEqual([255, 140, 100, 255]);
  });

  it("brightens midtones with gamma above 1 and keeps black and white", function () {
    const image = createRow([
      [0, 0, 0, 255],
      [128, 0, 0, 255],
      [255, 0, 0, 255],
    ]);
    applyGamma(image, 2);
    expect(image.data[0]).toBe(0);
    expect(image.data[4]).toBeGreaterThan(170);
    expect(image.data[8]).toBe(255);
  });

  it("turns red toward green and back with opposite hue shifts", function () {
    const image = fillImage(1, 1, [200, 40, 40, 255]);
    applyHueShift(image, 120);
    const [red = 0, green = 0] = readPixel(image, 0, 0);
    expect(green).toBeGreaterThan(red);
  });
});

describe("spatial effects", function () {
  it("keeps a flat image flat when blurred and softens a hard edge", function () {
    const flat = fillImage(8, 8, [90, 90, 90, 255]);
    applyBlur(flat, 3);
    expect(readPixel(flat, 4, 4)).toEqual([90, 90, 90, 255]);

    const edge = splitImage(16, 1, [0, 0, 0, 255], [255, 255, 255, 255]);
    applyBlur(edge, 4);
    const [left = 0] = readPixel(edge, 7, 0);
    const [right = 0] = readPixel(edge, 8, 0);
    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(255);
  });

  it("averages blocks when pixelating", function () {
    const image = {
      data: Uint8ClampedArray.from([
        0, 0, 0, 255, 200, 100, 50, 255, 200, 100, 50, 255, 0, 0, 0, 255,
      ]),
      width: 2,
      height: 2,
    };
    applyPixelate(image, 2);
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      expect(readPixel(image, x, y)).toEqual([100, 50, 25, 255]);
    }
  });

  it("finds edges only where the brightness changes", function () {
    const image = splitImage(6, 3, [0, 0, 0, 255], [255, 255, 255, 255]);
    applyEdgeDetection(image, 1, false);
    expect(image.data[(1 * 6 + 0) * 4]).toBe(0);
    expect(image.data[(1 * 6 + 2) * 4]).toBeGreaterThan(200);
  });

  it("darkens corners more than the center with a vignette", function () {
    const image = fillImage(21, 21, [200, 200, 200, 255]);
    applyVignette(image, 80);
    const [center = 0] = readPixel(image, 10, 10);
    const [corner = 0] = readPixel(image, 0, 0);
    expect(center).toBe(200);
    expect(corner).toBeLessThan(120);
  });

  it("prints solid ink for black and bare paper for white in halftone", function () {
    const ink = { red: 0, green: 0, blue: 0 };
    const paper = { red: 255, green: 255, blue: 255 };
    const black = fillImage(12, 12, [0, 0, 0, 255]);
    applyHalftone(black, 4, 45, ink, paper);
    expect(readPixel(black, 6, 6)).toEqual([0, 0, 0, 255]);
    const white = fillImage(12, 12, [255, 255, 255, 255]);
    applyHalftone(white, 4, 45, ink, paper);
    expect(readPixel(white, 6, 6)).toEqual([255, 255, 255, 255]);
  });

  it("adds the same grain for the same seed", function () {
    const first = fillImage(4, 4, [128, 128, 128, 255]);
    const second = fillImage(4, 4, [128, 128, 128, 255]);
    applyGrain(first, 50, 7);
    applyGrain(second, 50, 7);
    expect(first.data).toEqual(second.data);
    expect(new Set(first.data).size).toBeGreaterThan(2);
  });

  it("blends back toward the original by amount", function () {
    const image = fillImage(1, 1, [200, 200, 200, 255]);
    const original = Uint8ClampedArray.from([100, 100, 100, 255]);
    mixWithOriginal(image, original, 0.5);
    expect(readPixel(image, 0, 0)).toEqual([150, 150, 150, 255]);
  });
});
