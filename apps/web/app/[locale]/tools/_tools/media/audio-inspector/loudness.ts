import { gainToDecibels } from "../shared/audio-clip";

export interface LoudnessStats {
  /** Integrated loudness per ITU-R BS.1770, in LUFS, or `-Infinity` for silence. */
  integratedLufs: number;
  peakDecibels: number;
  rmsDecibels: number;
}

interface Biquad {
  a1: number;
  a2: number;
  b0: number;
  b1: number;
  b2: number;
}

/**
 * The two BS.1770 K-weighting stages, a high shelf for the head's effect and a high-pass,
 * designed for any sample rate (they match the standard's 48 kHz coefficients).
 */
export function createKWeightingFilters(sampleRate: number): [Biquad, Biquad] {
  const shelfK = Math.tan((Math.PI * 1681.974_450_955_533) / sampleRate);
  const shelfQ = 0.707_175_236_955_419_6;
  const highGain = 10 ** (3.999_843_853_973_347 / 20);
  const bandGain = highGain ** 0.499_666_774_154_541_6;
  const shelfNorm = 1 + shelfK / shelfQ + shelfK * shelfK;
  const passK = Math.tan((Math.PI * 38.135_470_876_024_44) / sampleRate);
  const passQ = 0.500_327_037_323_877_3;
  const passNorm = 1 + passK / passQ + passK * passK;
  return [
    {
      a1: (2 * (shelfK * shelfK - 1)) / shelfNorm,
      a2: (1 - shelfK / shelfQ + shelfK * shelfK) / shelfNorm,
      b0: (highGain + (bandGain * shelfK) / shelfQ + shelfK * shelfK) / shelfNorm,
      b1: (2 * (shelfK * shelfK - highGain)) / shelfNorm,
      b2: (highGain - (bandGain * shelfK) / shelfQ + shelfK * shelfK) / shelfNorm,
    },
    {
      a1: (2 * (passK * passK - 1)) / passNorm,
      a2: (1 - passK / passQ + passK * passK) / passNorm,
      b0: 1,
      b1: -2,
      b2: 1,
    },
  ];
}

function filterChannel(input: Float32Array, filters: readonly Biquad[]) {
  let signal = Float64Array.from(input);
  for (const { a1, a2, b0, b1, b2 } of filters) {
    const output = new Float64Array(signal.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let index = 0; index < signal.length; index += 1) {
      const x = signal[index] ?? 0;
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      output[index] = y;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
    }
    signal = output;
  }
  return signal;
}

const absoluteGate = -70;
const relativeGate = -10;

function blockLoudness(energy: number) {
  return -0.691 + 10 * Math.log10(energy);
}

/** Measures sample peak, RMS level, and gated integrated loudness (LUFS) of audio. */
export function measureLoudness(
  channels: readonly Float32Array[],
  sampleRate: number,
): LoudnessStats {
  let peak = 0;
  let sumSquares = 0;
  let sampleCount = 0;
  for (const channel of channels) {
    for (const value of channel) {
      const magnitude = Math.abs(value);
      if (magnitude > peak) peak = magnitude;
      sumSquares += value * value;
    }
    sampleCount += channel.length;
  }
  const length = channels[0]?.length ?? 0;
  const weighted = channels.map(function weight(channel) {
    return filterChannel(channel, createKWeightingFilters(sampleRate));
  });
  const blockLength = Math.min(length, Math.round(0.4 * sampleRate));
  const step = Math.max(1, Math.round(0.1 * sampleRate));
  const energies: number[] = [];
  for (let start = 0; start + Math.max(1, blockLength) <= length; start += step) {
    let energy = 0;
    for (const [channelIndex, channel] of weighted.entries()) {
      let sum = 0;
      for (let index = start; index < start + blockLength; index += 1)
        sum += (channel[index] ?? 0) ** 2;
      energy += (channelIndex >= 3 ? 1.41 : 1) * (sum / blockLength);
    }
    energies.push(energy);
  }
  const aboveAbsolute = energies.filter(function passesAbsoluteGate(energy) {
    return energy > 0 && blockLoudness(energy) > absoluteGate;
  });
  const integratedLufs = gatedLoudness(aboveAbsolute);
  return {
    integratedLufs,
    peakDecibels: gainToDecibels(peak),
    rmsDecibels: gainToDecibels(Math.sqrt(sumSquares / Math.max(1, sampleCount))),
  };
}

function mean(values: readonly number[]) {
  return (
    values.reduce(function sum(total, value) {
      return total + value;
    }, 0) / Math.max(1, values.length)
  );
}

function gatedLoudness(energies: readonly number[]) {
  if (energies.length === 0) return Number.NEGATIVE_INFINITY;
  const threshold = blockLoudness(mean(energies)) + relativeGate;
  const aboveRelative = energies.filter(function passesRelativeGate(energy) {
    return blockLoudness(energy) > threshold;
  });
  return aboveRelative.length === 0 ? Number.NEGATIVE_INFINITY : blockLoudness(mean(aboveRelative));
}
