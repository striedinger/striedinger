import { describe, expect, it } from "vitest";

import { indexFrame } from "./dither-frame";
import { framesPerSecondToDelay, toGifDelay, toRepeatValue } from "./gif-timing";

describe("GIF timing", function () {
  it("rounds delays to hundredths and keeps them at 20 ms or more", function () {
    expect(toGifDelay(123)).toBe(120);
    expect(toGifDelay(5)).toBe(20);
    expect(framesPerSecondToDelay(25)).toBe(40);
    expect(framesPerSecondToDelay(12)).toBe(80);
  });

  it("maps play counts to NETSCAPE repeat values", function () {
    expect(toRepeatValue(0)).toBe(0);
    expect(toRepeatValue(1)).toBe(-1);
    expect(toRepeatValue(3)).toBe(2);
  });
});

const blackAndWhite = [
  [0, 0, 0],
  [255, 255, 255],
];

function solidGray(width: number, height: number, value: number) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < pixels.length; index += 4) {
    pixels.set([value, value, value, 255], index);
  }
  return pixels;
}

describe("indexFrame", function () {
  it("maps to the nearest color without dithering", function () {
    const indices = indexFrame(solidGray(4, 4, 100), 4, 4, blackAndWhite, {
      dither: false,
      transparentIndex: -1,
    });
    expect(new Set(indices)).toEqual(new Set([0]));
  });

  it("dithers mid gray into an even mix of black and white", function () {
    const indices = indexFrame(solidGray(32, 32, 128), 32, 32, blackAndWhite, {
      dither: true,
      transparentIndex: -1,
    });
    const whites = indices.filter(function isWhite(index) {
      return index === 1;
    }).length;
    expect(whites / indices.length).toBeCloseTo(0.5, 1);
  });

  it("uses the transparent index for clear pixels and never otherwise", function () {
    const pixels = new Uint8ClampedArray([255, 255, 255, 0, 250, 250, 250, 255]);
    const palette = [
      [0, 0, 0],
      [255, 255, 255],
      [250, 250, 250],
    ];
    expect(
      Array.from(indexFrame(pixels, 2, 1, palette, { dither: false, transparentIndex: 2 })),
    ).toEqual([2, 1]);
  });
});
