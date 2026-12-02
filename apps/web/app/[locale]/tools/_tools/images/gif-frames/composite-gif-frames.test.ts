import { describe, expect, it } from "vitest";

import { compositeGifFrames, type GifPatchFrame } from "./composite-gif-frames";

const red = [255, 0, 0, 255];
const blue = [0, 0, 255, 255];
const clear = [0, 0, 0, 0];

function patch(pixels: number[][]) {
  return new Uint8ClampedArray(pixels.flat());
}

function pixelsOf(frame: { pixels: Uint8ClampedArray } | undefined) {
  const result: number[][] = [];
  if (!frame) return result;
  for (let index = 0; index < frame.pixels.length; index += 4) {
    result.push(Array.from(frame.pixels.subarray(index, index + 4)));
  }
  return result;
}

const background: GifPatchFrame = {
  delay: 100,
  dims: { left: 0, top: 0, width: 2, height: 1 },
  disposalType: 1,
  patch: patch([red, red]),
};

function overlay(disposalType: number): GifPatchFrame {
  return {
    delay: 50,
    dims: { left: 1, top: 0, width: 1, height: 1 },
    disposalType,
    patch: patch([blue]),
  };
}

const transparentNoop: GifPatchFrame = {
  delay: 50,
  dims: { left: 0, top: 0, width: 2, height: 1 },
  disposalType: 1,
  patch: patch([clear, clear]),
};

describe("compositeGifFrames", function () {
  it("draws partial frames over earlier ones and lets transparency show through", function () {
    const frames = compositeGifFrames([background, overlay(1), transparentNoop], 2, 1);
    expect(pixelsOf(frames[1])).toEqual([red, blue]);
    expect(pixelsOf(frames[2])).toEqual([red, blue]);
    expect(
      frames.map(function selectDelay(frame) {
        return frame.delay;
      }),
    ).toEqual([100, 50, 50]);
  });

  it("clears a frame's area after it when its disposal restores the background", function () {
    const frames = compositeGifFrames([background, overlay(2), transparentNoop], 2, 1);
    expect(pixelsOf(frames[1])).toEqual([red, blue]);
    expect(pixelsOf(frames[2])).toEqual([red, clear]);
  });

  it("restores the previous picture after a frame that asks for it", function () {
    const frames = compositeGifFrames([background, overlay(3), transparentNoop], 2, 1);
    expect(pixelsOf(frames[2])).toEqual([red, red]);
  });
});
