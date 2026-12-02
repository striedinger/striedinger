import { describe, expect, it } from "vitest";

import { computeWaveformPeaks } from "./waveform-peaks";

describe("computeWaveformPeaks", function () {
  it("keeps the extremes of each bucket across channels", function () {
    const peaks = computeWaveformPeaks(
      [Float32Array.from([0.1, -0.5, 0.2, 0.9]), Float32Array.from([-0.7, 0, 0, 0])],
      2,
    );
    expect(Array.from(peaks.minimum)).toEqual([Math.fround(-0.7), 0]);
    expect(Array.from(peaks.maximum)).toEqual([Math.fround(0.1), Math.fround(0.9)]);
  });
});
