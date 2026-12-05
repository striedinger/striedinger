import { describe, expect, it } from "vitest";

import {
  axisFrequencies,
  formatFrequencyLabel,
  frequencyToPosition,
  positionToFrequency,
} from "./spectrogram-scale";

describe("frequency scales", function () {
  it("maps positions to frequencies and back", function () {
    expect(positionToFrequency(0.5, 22_050, "linear")).toBe(11_025);
    expect(
      frequencyToPosition(positionToFrequency(0.3, 24_000, "logarithmic"), 24_000, "logarithmic"),
    ).toBeCloseTo(0.3, 9);
    expect(positionToFrequency(0, 24_000, "logarithmic")).toBe(20);
  });

  it("labels the axis with round numbers below Nyquist", function () {
    expect(axisFrequencies(8000, "logarithmic")).toEqual([50, 100, 200, 500, 1000, 2000, 5000]);
    expect(axisFrequencies(22_050, "linear")).toEqual([5000, 10_000, 15_000, 20_000]);
    expect(axisFrequencies(8000, "linear")).toEqual([2000, 4000, 6000]);
    expect(formatFrequencyLabel(2500)).toBe("2.5k");
    expect(formatFrequencyLabel(440)).toBe("440");
  });
});
