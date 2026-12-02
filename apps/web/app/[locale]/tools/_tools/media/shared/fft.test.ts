import { describe, expect, it } from "vitest";

import { fft } from "./fft";

function naiveDft(input: readonly number[]) {
  const size = input.length;
  return Array.from({ length: size }, function computeBin(_, bin) {
    let real = 0;
    let imaginary = 0;
    for (const [index, value] of input.entries()) {
      const angle = (-2 * Math.PI * bin * index) / size;
      real += value * Math.cos(angle);
      imaginary += value * Math.sin(angle);
    }
    return { imaginary, real };
  });
}

function valueAt(values: Float64Array, index: number) {
  return values[index] ?? 0;
}

describe("fft", function () {
  it("matches a direct DFT", function () {
    const input = [0.3, -1, 2.5, 0, 1, 0.25, -0.75, 4];
    const real = Float64Array.from(input);
    const imaginary = new Float64Array(input.length);
    fft(real, imaginary);
    for (const [bin, expected] of naiveDft(input).entries()) {
      expect(real[bin]).toBeCloseTo(expected.real, 10);
      expect(imaginary[bin]).toBeCloseTo(expected.imaginary, 10);
    }
  });

  it("puts a sine's energy in its frequency bin", function () {
    const size = 1024;
    const real = new Float64Array(size);
    for (let index = 0; index < size; index += 1)
      real[index] = Math.sin((2 * Math.PI * 37 * index) / size);
    const imaginary = new Float64Array(size);
    fft(real, imaginary);
    const magnitudes = Array.from(real, function magnitude(value, bin) {
      return Math.hypot(value, valueAt(imaginary, bin));
    });
    expect(magnitudes[37]).toBeCloseTo(size / 2, 6);
    expect(magnitudes[36]).toBeLessThan(1e-6);
  });

  it("rejects sizes that are not powers of two", function () {
    expect(function transform() {
      fft(new Float64Array(6), new Float64Array(6));
    }).toThrow(RangeError);
  });
});
