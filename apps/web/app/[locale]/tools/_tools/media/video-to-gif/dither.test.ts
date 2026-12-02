import { describe, expect, it } from "vitest";

import { ditherToPalette } from "./dither";

const blackAndWhite = [
  [0, 0, 0],
  [255, 255, 255],
];

function solidImage(width: number, height: number, value: number) {
  const pixels = new Uint8Array(width * height * 4);
  for (let index = 0; index < width * height; index += 1) {
    pixels.set([value, value, value, 255], index * 4);
  }
  return pixels;
}

function countOf(indices: Uint8Array, value: number) {
  return indices.filter(function matches(index) {
    return index === value;
  }).length;
}

describe("ditherToPalette", function () {
  it("maps exact palette colors without noise", function () {
    const indices = ditherToPalette(solidImage(8, 8, 255), 8, 8, blackAndWhite);
    expect(countOf(indices, 1)).toBe(64);
  });

  it("mixes palette colors to approximate a gray in between", function () {
    const indices = ditherToPalette(solidImage(32, 32, 128), 32, 32, blackAndWhite);
    const whiteShare = countOf(indices, 1) / indices.length;
    expect(whiteShare).toBeGreaterThan(0.45);
    expect(whiteShare).toBeLessThan(0.55);
  });

  it("rounds to the nearest color when dithering is off", function () {
    const indices = ditherToPalette(solidImage(16, 16, 128), 16, 16, blackAndWhite, 0);
    expect(countOf(indices, 1)).toBe(256);
  });
});
