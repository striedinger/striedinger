import { GIFEncoder } from "gifenc";
import { describe, expect, it } from "vitest";

import { decodeGif } from "./decode-gif";

describe("decodeGif", function () {
  it("decodes every frame with its delay", function () {
    const encoder = GIFEncoder();
    const palette = [
      [255, 0, 0],
      [0, 0, 255],
    ];
    encoder.writeFrame(new Uint8Array([0, 0, 1, 1]), 2, 2, { palette, delay: 100 });
    encoder.writeFrame(new Uint8Array([1, 1, 0, 0]), 2, 2, { palette, delay: 250 });
    encoder.finish();
    const bytes = encoder.bytes();
    const decoded = decodeGif(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    );
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(2);
    expect(
      decoded.frames.map(function selectDelay(frame) {
        return frame.delay;
      }),
    ).toEqual([100, 250]);
    const red = [255, 0, 0, 255];
    const blue = [0, 0, 255, 255];
    expect(
      decoded.frames.map(function selectPixels(frame) {
        return Array.from(frame.pixels);
      }),
    ).toEqual([
      [...red, ...red, ...blue, ...blue],
      [...blue, ...blue, ...red, ...red],
    ]);
  });
});
