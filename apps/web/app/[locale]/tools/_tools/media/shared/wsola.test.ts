import { describe, expect, it } from "vitest";

import { timeStretch } from "./wsola";

const sampleRate = 16_000;

function sine(frequency: number, length: number) {
  return Float32Array.from({ length }, function sampleAt(_, index) {
    return 0.8 * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
  });
}

function countRisingZeroCrossings(samples: Float32Array, start: number, end: number) {
  let crossings = 0;
  for (let index = start + 1; index < end; index += 1) {
    if ((samples[index - 1] ?? 0) < 0 && (samples[index] ?? 0) >= 0) crossings += 1;
  }
  return crossings;
}

function firstChannel(channels: readonly Float32Array[]) {
  const [channel] = channels;
  if (!channel) throw new Error("Missing output");
  return channel;
}

describe("timeStretch", function () {
  it("makes the output length the input length divided by the tempo", function () {
    const input = [sine(220, sampleRate * 2)];
    expect(timeStretch(input, 2, sampleRate)[0]).toHaveLength(sampleRate);
    expect(timeStretch(input, 0.5, sampleRate)[0]).toHaveLength(sampleRate * 4);
    expect(timeStretch(input, 1.25, sampleRate)[0]).toHaveLength(
      Math.round((sampleRate * 2) / 1.25),
    );
  });

  it("keeps the pitch of a tone while changing its duration", function () {
    const slower = firstChannel(timeStretch([sine(440, sampleRate)], 0.5, sampleRate));
    const faster = firstChannel(timeStretch([sine(440, sampleRate)], 1.6, sampleRate));
    const slowerFrequency =
      countRisingZeroCrossings(slower, sampleRate / 4, (sampleRate * 7) / 4) / 1.5;
    const fasterFrequency =
      (countRisingZeroCrossings(faster, 1000, faster.length - 1000) * sampleRate) /
      (faster.length - 2000);
    expect(slowerFrequency).toBeGreaterThan(430);
    expect(slowerFrequency).toBeLessThan(450);
    expect(fasterFrequency).toBeGreaterThan(430);
    expect(fasterFrequency).toBeLessThan(450);
  });

  it("moves every channel together", function () {
    const left = sine(300, sampleRate);
    const [stretchedLeft, stretchedRight] = timeStretch([left, left.slice()], 0.75, sampleRate);
    expect(stretchedRight).toEqual(stretchedLeft);
  });
});
