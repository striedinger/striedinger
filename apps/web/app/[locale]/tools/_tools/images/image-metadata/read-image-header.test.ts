import { describe, expect, it } from "vitest";

import { readImageHeader } from "./read-image-header";

function bytesOf(...parts: (number[] | string)[]) {
  return new Uint8Array(
    parts.flatMap(function toBytes(part) {
      return typeof part === "string" ? Array.from(new TextEncoder().encode(part)) : part;
    }),
  );
}

describe("readImageHeader", function () {
  it("reads a PNG IHDR", function () {
    const png = bytesOf(
      [0x89],
      "PNG",
      [13, 10, 26, 10, 0, 0, 0, 13],
      "IHDR",
      [0, 0, 1, 0, 0, 0, 0, 200, 16, 6],
    );
    expect(readImageHeader(png)).toEqual({
      container: "png",
      width: 256,
      height: 200,
      bitsPerChannel: 16,
      colorModel: "rgba",
    });
  });

  it("skips JPEG application segments to the frame header", function () {
    const jpeg = bytesOf(
      [0xff, 0xd8, 0xff, 0xe1, 0, 4, 1, 2],
      [0xff, 0xc2, 0, 11, 8, 0x0b, 0xb8, 0x0f, 0xa0, 3, 1, 1, 1],
    );
    expect(readImageHeader(jpeg)).toEqual({
      container: "jpeg",
      bitsPerChannel: 8,
      height: 3000,
      width: 4000,
      colorModel: "rgb",
    });
  });

  it("reads GIF, lossless WebP, and HEIF sizes", function () {
    expect(readImageHeader(bytesOf("GIF89a", [10, 0, 20, 0]))).toMatchObject({
      width: 10,
      height: 20,
    });
    const width = 99;
    const height = 49;
    const bits = width | (height << 14) | (1 << 28);
    const webp = bytesOf(
      "RIFF",
      [0, 0, 0, 0],
      "WEBPVP8L",
      [5, 0, 0, 0, 0x2f],
      [bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, bits >>> 24],
    );
    expect(readImageHeader(webp)).toMatchObject({
      container: "webp",
      width: 100,
      height: 50,
      colorModel: "rgba",
    });
    const heic = bytesOf(
      [0, 0, 0, 24],
      "ftypheic",
      [0, 0, 0, 0, 0, 0, 0, 20],
      "ispe",
      [0, 0, 0, 0, 0, 0, 0x0f, 0xc0, 0, 0, 0x0b, 0xd0],
    );
    expect(readImageHeader(heic)).toMatchObject({ container: "heic", width: 4032, height: 3024 });
  });
});
