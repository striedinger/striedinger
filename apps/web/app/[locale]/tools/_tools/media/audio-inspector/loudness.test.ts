import { describe, expect, it } from "vitest";

import { createKWeightingFilters, measureLoudness } from "./loudness";

const sampleRate = 48_000;

function sine(frequency: number, seconds: number, amplitude: number) {
  return Float32Array.from({ length: seconds * sampleRate }, function sampleAt(_, index) {
    return amplitude * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
  });
}

describe("createKWeightingFilters", function () {
  it("matches the BS.1770 coefficients at 48 kHz", function () {
    const [shelf, highPass] = createKWeightingFilters(sampleRate);
    expect(shelf.b0).toBeCloseTo(1.535_124_859_586_97, 6);
    expect(shelf.a1).toBeCloseTo(-1.690_659_293_182_41, 6);
    expect(highPass.a1).toBeCloseTo(-1.990_047_454_833_98, 6);
    expect(highPass.a2).toBeCloseTo(0.990_072_250_366_21, 6);
  });
});

describe("measureLoudness", function () {
  it("reads a full-scale 997 Hz tone in one channel as -3.01 LUFS", function () {
    const stats = measureLoudness([sine(997, 5, 1)], sampleRate);
    expect(stats.integratedLufs).toBeCloseTo(-3.01, 1);
    expect(stats.peakDecibels).toBeCloseTo(0, 2);
    expect(stats.rmsDecibels).toBeCloseTo(-3.01, 2);
  });

  it("adds the energy of both stereo channels", function () {
    const tone = sine(997, 3, 0.5);
    expect(measureLoudness([tone, tone], sampleRate).integratedLufs).toBeCloseTo(-6.02, 1);
  });

  it("gates out silence", function () {
    expect(measureLoudness([new Float32Array(sampleRate)], sampleRate).integratedLufs).toBe(
      -Infinity,
    );
  });
});
