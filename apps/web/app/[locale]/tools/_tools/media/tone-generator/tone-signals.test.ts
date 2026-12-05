import { describe, expect, it } from "vitest";

import type { AudioClip } from "../shared/audio-clip";

import {
  binauralFrequencies,
  dtmfFrequencies,
  frequencyToSlider,
  parseDtmfSequence,
  renderDtmf,
  renderTone,
  sliderToFrequency,
  sweepFrequencyAt,
  waveformSample,
} from "./tone-signals";

function sampleAt(clip: AudioClip, channel: number, index: number) {
  return clip.channels[channel]?.[index];
}

describe("DTMF", function () {
  it("uses the standard row and column frequencies", function () {
    expect(dtmfFrequencies("1")).toEqual({ high: 1209, low: 697 });
    expect(dtmfFrequencies("5")).toEqual({ high: 1336, low: 770 });
    expect(dtmfFrequencies("9")).toEqual({ high: 1477, low: 852 });
    expect(dtmfFrequencies("0")).toEqual({ high: 1336, low: 941 });
    expect(dtmfFrequencies("#")).toEqual({ high: 1477, low: 941 });
    expect(dtmfFrequencies("D")).toEqual({ high: 1633, low: 941 });
  });

  it("keeps only dialable characters", function () {
    expect(parseDtmfSequence("+1 (555) 01-23 *#a")).toEqual([
      "1",
      "5",
      "5",
      "5",
      "0",
      "1",
      "2",
      "3",
      "*",
      "#",
      "A",
    ]);
  });

  it("renders tones separated by gaps", function () {
    const clip = renderDtmf({
      gapSeconds: 0.05,
      keys: ["1", "2", "3"],
      sampleRate: 8000,
      toneSeconds: 0.1,
      volume: 1,
    });
    expect(clip.channels[0]).toHaveLength(3 * 800 + 2 * 400);
    expect(sampleAt(clip, 0, 1000)).toBe(0);
  });
});

describe("frequency slider", function () {
  it("spans 20 Hz to 20 kHz logarithmically", function () {
    expect(sliderToFrequency(0)).toBeCloseTo(20, 6);
    expect(sliderToFrequency(1)).toBeCloseTo(20_000, 6);
    expect(sliderToFrequency(0.5)).toBeCloseTo(Math.sqrt(20 * 20_000), 6);
    expect(frequencyToSlider(sliderToFrequency(0.37))).toBeCloseTo(0.37, 9);
  });
});

describe("signals", function () {
  it("draws each waveform's shape", function () {
    expect(waveformSample("sine", 0.25)).toBeCloseTo(1, 9);
    expect(waveformSample("square", 0.75)).toBe(-1);
    expect(waveformSample("sawtooth", 0.75)).toBeCloseTo(0.5, 9);
    expect(waveformSample("triangle", 0.5)).toBeCloseTo(1, 9);
  });

  it("sweeps linearly or by octaves", function () {
    expect(sweepFrequencyAt(100, 1000, 0.5, "linear")).toBe(550);
    expect(sweepFrequencyAt(100, 400, 0.5, "logarithmic")).toBeCloseTo(200, 9);
  });

  it("puts the beat frequency in the right ear", function () {
    expect(binauralFrequencies(200, 10)).toEqual({ left: 200, right: 210 });
  });

  it("renders a tone in one ear, ramped so it starts silent", function () {
    const clip = renderTone({
      channel: "left",
      frequency: 1000,
      sampleRate: 8000,
      seconds: 1,
      volume: 0.5,
      waveform: "square",
    });
    expect(clip.channels[0]).toHaveLength(8000);
    expect(sampleAt(clip, 0, 0)).toBe(0);
    expect(sampleAt(clip, 0, 4000)).toBe(0.5);
    expect(sampleAt(clip, 1, 4000)).toBe(0);
  });
});
