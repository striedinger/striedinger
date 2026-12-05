import { describe, expect, it } from "vitest";

import { encodeWav } from "./wav";

async function readView(blob: Blob) {
  return new DataView(await blob.arrayBuffer());
}

function readText(view: DataView, offset: number, length: number) {
  return String.fromCodePoint(
    ...Array.from({ length }, function readByte(_, index) {
      return view.getUint8(offset + index);
    }),
  );
}

function readInt16s(view: DataView, offset: number, count: number) {
  return Array.from({ length: count }, function readSample(_, index) {
    return view.getInt16(offset + index * 2, true);
  });
}

function readBytes(view: DataView, offset: number, count: number) {
  return Array.from({ length: count }, function readByte(_, index) {
    return view.getUint8(offset + index);
  });
}

describe("encodeWav", function () {
  it("writes a 16-bit PCM header and interleaved, clamped samples", async function () {
    const view = await readView(
      encodeWav(
        {
          channels: [Float32Array.from([0, 1, -1]), Float32Array.from([0.5, 2, -0.5])],
          sampleRate: 44_100,
        },
        16,
      ),
    );
    expect(readText(view, 0, 4)).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(view.byteLength - 8);
    expect(readText(view, 8, 8)).toBe("WAVEfmt ");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44_100);
    expect(view.getUint32(28, true)).toBe(44_100 * 4);
    expect(view.getUint16(32, true)).toBe(4);
    expect(view.getUint16(34, true)).toBe(16);
    expect(readText(view, 36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(12);
    expect(readInt16s(view, 44, 6)).toEqual([0, 16_384, 32_767, 32_767, -32_768, -16_384]);
  });

  it("writes 24-bit samples as three little-endian bytes", async function () {
    const view = await readView(
      encodeWav({ channels: [Float32Array.from([-1, 1])], sampleRate: 8000 }, 24),
    );
    expect(view.getUint16(34, true)).toBe(24);
    expect(view.getUint32(40, true)).toBe(6);
    expect(readBytes(view, 44, 6)).toEqual([0x00, 0x00, 0x80, 0xff, 0xff, 0x7f]);
  });

  it("marks 32-bit output as IEEE float with a fact chunk", async function () {
    const view = await readView(
      encodeWav({ channels: [Float32Array.from([0.25])], sampleRate: 48_000 }, 32),
    );
    expect(view.getUint16(20, true)).toBe(3);
    expect(readText(view, 38, 4)).toBe("fact");
    expect(view.getUint32(46, true)).toBe(1);
    expect(readText(view, 50, 4)).toBe("data");
    expect(view.getFloat32(58, true)).toBe(0.25);
  });
});
