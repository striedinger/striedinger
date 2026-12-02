import { describe, expect, it } from "vitest";

import { resampleChannel } from "./resample";

function sine(frequency: number, sampleRate: number, length: number) {
  return Float32Array.from({ length }, function sampleAt(_, index) {
    return Math.sin((2 * Math.PI * frequency * index) / sampleRate);
  });
}

function rms(samples: Float32Array, start: number, end: number) {
  let sum = 0;
  for (let index = start; index < end; index += 1) sum += (samples[index] ?? 0) ** 2;
  return Math.sqrt(sum / (end - start));
}

function largestDifference(first: Float32Array, second: Float32Array, start: number, end: number) {
  let largest = 0;
  for (let index = start; index < end; index += 1) {
    largest = Math.max(largest, Math.abs((first[index] ?? 0) - (second[index] ?? 0)));
  }
  return largest;
}

describe("resampleChannel", function () {
  it("scales the length by the ratio", function () {
    expect(resampleChannel(new Float32Array(48_000), 44_100 / 48_000)).toHaveLength(44_100);
    expect(resampleChannel(new Float32Array(1000), 2)).toHaveLength(2000);
  });

  it("keeps an in-band tone's frequency and level", function () {
    const output = resampleChannel(sine(1000, 48_000, 4800), 44_100 / 48_000);
    const expected = sine(1000, 44_100, output.length);
    expect(largestDifference(output, expected, 200, output.length - 200)).toBeLessThan(0.01);
  });

  it("filters out tones above the new Nyquist frequency", function () {
    const output = resampleChannel(sine(12_000, 48_000, 9600), 16_000 / 48_000);
    expect(rms(output, 200, output.length - 200)).toBeLessThan(0.02);
  });
});
