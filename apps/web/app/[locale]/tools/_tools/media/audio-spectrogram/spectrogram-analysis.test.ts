import { describe, expect, it } from "vitest";

import { sampleColormap } from "./colormaps";
import { computeSpectrogram } from "./spectrogram-analysis";

const sampleRate = 16_000;

function sine(frequency: number, seconds: number, amplitude = 1) {
  return Float32Array.from({ length: seconds * sampleRate }, function sampleAt(_, index) {
    return amplitude * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
  });
}

function loudestBin(levels: Float32Array, column: number, binCount: number) {
  let best = 0;
  for (let bin = 1; bin < binCount; bin += 1) {
    if (
      (levels[column * binCount + bin] ?? -Infinity) >
      (levels[column * binCount + best] ?? -Infinity)
    )
      best = bin;
  }
  return best;
}

describe("computeSpectrogram", function () {
  it("puts a tone's energy at its frequency and finds its pitch", function () {
    const spectrogram = computeSpectrogram(sine(1000, 1, 0.5), sampleRate, 1024, 200);
    expect(spectrogram.binCount).toBe(513);
    expect(loudestBin(spectrogram.decibels, 3, spectrogram.binCount)).toBe(64);
    expect(spectrogram.decibels[3 * spectrogram.binCount + 64]).toBeCloseTo(
      20 * Math.log10(0.5),
      0,
    );
    expect(spectrogram.pitches[3]).toBeCloseTo(1000, -1);
  });

  it("estimates pitches between bins", function () {
    const spectrogram = computeSpectrogram(sine(440, 1), sampleRate, 2048, 50);
    expect(spectrogram.pitches[5]).toBeCloseTo(440, 0);
  });

  it("limits the number of columns for long audio", function () {
    const spectrogram = computeSpectrogram(new Float32Array(sampleRate * 60), sampleRate, 512, 300);
    expect(spectrogram.columnCount).toBeLessThanOrEqual(300);
    expect(spectrogram.pitches[0]).toBe(0);
  });
});

describe("sampleColormap", function () {
  it("runs between its end colors", function () {
    expect(sampleColormap("grayscale", 0)).toEqual([0, 0, 0]);
    expect(sampleColormap("grayscale", 0.5)).toEqual([128, 128, 128]);
    expect(sampleColormap("viridis", 1)).toEqual([253, 231, 37]);
  });
});
