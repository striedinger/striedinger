import { describe, expect, it } from "vitest";

import type { AudioClip } from "../shared/audio-clip";
import type { AudioOperation, FrameRange } from "./audio-operations";

import { applyAudioOperation, fadeGain } from "./audio-operations";

const sampleRate = 8000;

function tone(seconds: number, amplitude = 0.5, frequency = 440) {
  return Float32Array.from(
    { length: Math.round(seconds * sampleRate) },
    function sampleAt(_, index) {
      return amplitude * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
    },
  );
}

function concat(...parts: Float32Array[]) {
  const result = new Float32Array(
    parts.reduce(function sum(total, part) {
      return total + part.length;
    }, 0),
  );
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function clipOf(...channels: Float32Array[]): AudioClip {
  return { channels, sampleRate };
}

/** Applies an operation to the whole clip, or a range, and returns plain sample arrays. */
function apply(clip: AudioClip, operation: AudioOperation, range?: FrameRange) {
  const result = applyAudioOperation(
    clip,
    operation,
    range ?? { end: clip.channels[0]?.length ?? 0, start: 0 },
  );
  return result.channels;
}

function firstChannel(channels: readonly Float32Array[]) {
  const [channel] = channels;
  if (!channel) throw new Error("Missing channel");
  return channel;
}

function toArrays(channels: readonly Float32Array[]) {
  return channels.map(function toArray(channel) {
    return Array.from(channel);
  });
}

function peak(channel: Float32Array) {
  return channel.reduce(function largest(current, value) {
    return Math.max(current, Math.abs(value));
  }, 0);
}

function risingZeroCrossings(channel: Float32Array) {
  let count = 0;
  for (let index = 1; index < channel.length; index += 1) {
    if ((channel[index - 1] ?? 0) < 0 && (channel[index] ?? 0) >= 0) count += 1;
  }
  return count;
}

describe("applyAudioOperation", function () {
  it("trims to the selection or cuts it out", function () {
    const clip = clipOf(Float32Array.from([1, 2, 3, 4, 5]));
    expect(toArrays(apply(clip, { kind: "trim" }, { end: 4, start: 1 }))).toEqual([[2, 3, 4]]);
    expect(toArrays(apply(clip, { kind: "cut" }, { end: 4, start: 1 }))).toEqual([[1, 5]]);
  });

  it("normalizes the selection's peak to the target level without changing the input", function () {
    const clip = clipOf(tone(0.5, 0.25));
    const normalized = firstChannel(apply(clip, { kind: "normalize", peakDecibels: -6 }));
    expect(peak(normalized)).toBeCloseTo(10 ** (-6 / 20), 4);
    expect(peak(firstChannel(clip.channels))).toBeCloseTo(0.25, 2);
  });

  it("changes tempo without changing pitch, and speed with it", function () {
    const clip = clipOf(tone(1));
    const tempo = firstChannel(apply(clip, { factor: 2, kind: "tempo" }));
    const speed = firstChannel(apply(clip, { factor: 2, kind: "speed" }));
    expect(tempo).toHaveLength(sampleRate / 2);
    expect(speed).toHaveLength(sampleRate / 2);
    expect(risingZeroCrossings(tempo)).toBeLessThan(240);
    expect(risingZeroCrossings(speed)).toBeGreaterThan(430);
  });

  it("shifts pitch by an octave while keeping the length", function () {
    const shifted = firstChannel(
      apply(clipOf(tone(1, 0.5, 300)), { kind: "pitch", semitones: 12 }),
    );
    expect(shifted).toHaveLength(sampleRate);
    expect(risingZeroCrossings(shifted)).toBeGreaterThan(560);
    expect(risingZeroCrossings(shifted)).toBeLessThan(640);
  });

  it("removes long silences but keeps padding around sound", function () {
    const clip = clipOf(concat(tone(0.5), new Float32Array(sampleRate * 2), tone(0.5)));
    const result = firstChannel(
      apply(clip, {
        kind: "remove-silence",
        minimumSeconds: 0.5,
        paddingSeconds: 0.1,
        thresholdDecibels: -50,
      }),
    );
    expect(result.length / sampleRate).toBeGreaterThan(1.15);
    expect(result.length / sampleRate).toBeLessThan(1.25);
  });

  it("remixes channels", function () {
    const clip = clipOf(Float32Array.from([1, 1]), Float32Array.from([0, -1]));
    expect(toArrays(apply(clip, { kind: "channels", mode: "mono" }))).toEqual([[0.5, 0]]);
    expect(toArrays(apply(clip, { kind: "channels", mode: "swap" }))).toEqual([
      [0, -1],
      [1, 1],
    ]);
    expect(
      apply(clipOf(Float32Array.from([0.5])), { kind: "channels", mode: "stereo" }),
    ).toHaveLength(2);
  });

  it("fades the start of the selection in", function () {
    const faded = firstChannel(
      apply(clipOf(new Float32Array(sampleRate).fill(1)), {
        curve: "linear",
        kind: "fade-in",
        seconds: 0.5,
      }),
    );
    expect(faded[0]).toBe(0);
    expect(faded[sampleRate / 4]).toBeCloseTo(0.5, 3);
    expect(faded[sampleRate - 1]).toBe(1);
  });
});

describe("fadeGain", function () {
  it("runs from silence to full level on every curve", function () {
    for (const curve of ["linear", "exponential", "logarithmic", "s-curve"] as const) {
      expect(fadeGain(0, curve)).toBe(0);
      expect(fadeGain(1, curve)).toBe(1);
    }
    expect(fadeGain(0.5, "exponential")).toBeLessThan(fadeGain(0.5, "logarithmic"));
  });
});
