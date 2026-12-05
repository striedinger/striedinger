import { describe, expect, it } from "vitest";

import { fft } from "../shared/fft";
import { createRandom, generateLoopableNoise, generateNoise, warmthToCutoff } from "./noise-colors";

const sampleRate = 48_000;
const frameSize = 4096;

/** The average power per bin in a band, in decibels, averaged over many frames. */
function bandPowerDecibels(samples: Float32Array, lowHertz: number, highHertz: number) {
  const lowBin = Math.round((lowHertz / sampleRate) * frameSize);
  const highBin = Math.round((highHertz / sampleRate) * frameSize);
  let total = 0;
  let count = 0;
  for (let start = 0; start + frameSize <= samples.length; start += frameSize) {
    const real = Float64Array.from(samples.subarray(start, start + frameSize));
    const imaginary = new Float64Array(frameSize);
    fft(real, imaginary);
    for (let bin = lowBin; bin < highBin; bin += 1) {
      total += (real[bin] ?? 0) ** 2 + (imaginary[bin] ?? 0) ** 2;
      count += 1;
    }
  }
  return 10 * Math.log10(total / count);
}

/** How many decibels the spectrum rises (or falls) from 250–500 Hz to 4–8 kHz, four octaves up. */
function slopeOverFourOctaves(samples: Float32Array) {
  return bandPowerDecibels(samples, 4000, 8000) - bandPowerDecibels(samples, 250, 500);
}

function noise(color: Parameters<typeof generateNoise>[0]) {
  return generateNoise(color, frameSize * 64, createRandom(7));
}

describe("generateNoise", function () {
  it("gives each color its spectral slope", function () {
    expect(Math.abs(slopeOverFourOctaves(noise("white")))).toBeLessThan(1.5);
    expect(slopeOverFourOctaves(noise("pink"))).toBeCloseTo(-12, -0.5);
    expect(slopeOverFourOctaves(noise("brown"))).toBeLessThan(-20);
    expect(slopeOverFourOctaves(noise("blue"))).toBeGreaterThan(8);
    expect(slopeOverFourOctaves(noise("violet"))).toBeGreaterThan(20);
  });

  it("is repeatable with a seed and stays within full scale", function () {
    const first = generateNoise("brown", 1000, createRandom(3));
    expect(generateNoise("brown", 1000, createRandom(3))).toEqual(first);
    expect(Math.max(...first.map(Math.abs))).toBeLessThanOrEqual(1);
  });
});

describe("generateLoopableNoise", function () {
  it("returns the requested length", function () {
    expect(generateLoopableNoise("pink", 5000, 500, createRandom(1))).toHaveLength(5000);
  });
});

describe("warmthToCutoff", function () {
  it("lowers the cutoff as warmth rises", function () {
    expect(warmthToCutoff(0)).toBe(20_000);
    expect(warmthToCutoff(1)).toBeCloseTo(400, 6);
  });
});
