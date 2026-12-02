import { describe, expect, it } from "vitest";

import {
  defaultRemoveBackgroundSettings,
  estimateEdgeColor,
  findVisibleBounds,
  getColorDistance,
  removeBackground,
} from "./background-removal";

function createImage(width: number, height: number, pixel: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(pixel(x, y), (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

function readAlpha(image: { data: Uint8ClampedArray; width: number }, x: number, y: number) {
  return image.data[(y * image.width + x) * 4 + 3];
}

const backdrop = [245, 245, 240, 255];

function isInSquare(x: number, y: number) {
  return x >= 8 && x < 16 && y >= 8 && y < 16;
}

function createSquareOnBackdrop(square: number[]) {
  return createImage(24, 24, function pixel(x, y) {
    return isInSquare(x, y) ? square : backdrop;
  });
}

function createRingOnBackdrop(ring: number[]) {
  return createImage(24, 24, function pixel(x, y) {
    const isHole = x === 12 && y === 12;
    return isInSquare(x, y) && !isHole ? ring : backdrop;
  });
}

function createHalves(left: number[], right: number[]) {
  return createImage(10, 1, function pixel(x) {
    return x < 5 ? left : right;
  });
}

describe("background removal", function () {
  it("measures color distance from 0 to 100", function () {
    expect(getColorDistance(10, 20, 30, { red: 10, green: 20, blue: 30 })).toBe(0);
    expect(getColorDistance(0, 0, 0, { red: 255, green: 255, blue: 255 })).toBeCloseTo(100);
  });

  it("finds the backdrop color from the edges", function () {
    const image = createSquareOnBackdrop([200, 30, 30, 255]);
    expect(estimateEdgeColor(image)).toEqual({ red: 245, green: 245, blue: 240 });
  });

  it("clears a plain backdrop and keeps the subject", function () {
    const image = createSquareOnBackdrop([200, 30, 30, 255]);
    removeBackground(image, { ...defaultRemoveBackgroundSettings, softness: 0 });
    expect(readAlpha(image, 0, 0)).toBe(0);
    expect(readAlpha(image, 12, 12)).toBe(255);
    expect(findVisibleBounds(image)).toEqual({ x: 8, y: 8, width: 8, height: 8 });
  });

  it("keeps backdrop-colored areas enclosed by the subject in plain mode but not in color mode", function () {
    const image = createRingOnBackdrop([20, 20, 20, 255]);
    const copy = { ...image, data: Uint8ClampedArray.from(image.data) };
    removeBackground(image, { ...defaultRemoveBackgroundSettings, softness: 0 });
    expect(readAlpha(image, 12, 12)).toBe(255);
    removeBackground(copy, {
      ...defaultRemoveBackgroundSettings,
      mode: "color",
      backgroundColor: "#f5f5f0",
      softness: 0,
    });
    expect(readAlpha(copy, 12, 12)).toBe(0);
  });

  it("keeps dark ink and drops the paper when extracting a signature", function () {
    const image = createHalves([30, 30, 40, 255], [235, 232, 225, 255]);
    removeBackground(image, { ...defaultRemoveBackgroundSettings, mode: "ink", softness: 0 });
    expect(readAlpha(image, 0, 0)).toBe(255);
    expect(readAlpha(image, 9, 0)).toBe(0);
  });

  it("keys out a green screen", function () {
    const image = createHalves([0, 177, 64, 255], [210, 160, 130, 255]);
    removeBackground(image, { ...defaultRemoveBackgroundSettings, mode: "chroma", softness: 0 });
    expect(readAlpha(image, 0, 0)).toBe(0);
    expect(readAlpha(image, 9, 0)).toBe(255);
  });

  it("reports no bounds for a fully transparent image", function () {
    expect(
      findVisibleBounds(
        createImage(3, 3, function pixel() {
          return [0, 0, 0, 0];
        }),
      ),
    ).toBeNull();
  });
});
