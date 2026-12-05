import { createHannWindow, fft } from "../shared/fft";

export interface Spectrogram {
  /** Frequency bins per column: `windowSize / 2 + 1`. */
  binCount: number;
  columnCount: number;
  /** Decibels relative to full scale, column after column. */
  decibels: Float32Array;
  /** The strongest pitch in each column in hertz, or 0 where there is none. */
  pitches: Float32Array;
  sampleRate: number;
  /** Seconds between the starts of consecutive columns. */
  secondsPerColumn: number;
  windowSize: number;
}

const silenceFloor = -160;
const minimumPitch = 40;
const maximumPitch = 5000;
const pitchThresholdDecibels = -60;

/**
 * Finds the loudest frequency between 40 Hz and 5 kHz in a magnitude spectrum, refined
 * between bins by fitting a parabola through the peak and its neighbors.
 */
export function dominantFrequency(
  magnitudes: ArrayLike<number>,
  sampleRate: number,
  windowSize: number,
) {
  const binHertz = sampleRate / windowSize;
  const first = Math.max(1, Math.floor(minimumPitch / binHertz));
  const last = Math.min(magnitudes.length - 2, Math.ceil(maximumPitch / binHertz));
  let peakBin = -1;
  let peak = 0;
  for (let bin = first; bin <= last; bin += 1) {
    const value = magnitudes[bin] ?? 0;
    if (value > peak) {
      peak = value;
      peakBin = bin;
    }
  }
  if (peakBin < 0) return 0;
  const left = Math.log(Math.max(1e-12, magnitudes[peakBin - 1] ?? 0));
  const center = Math.log(Math.max(1e-12, peak));
  const right = Math.log(Math.max(1e-12, magnitudes[peakBin + 1] ?? 0));
  const denominator = left - 2 * center + right;
  const offset = denominator === 0 ? 0 : (0.5 * (left - right)) / denominator;
  return (peakBin + Math.max(-0.5, Math.min(0.5, offset))) * binHertz;
}

/**
 * Computes a short-time Fourier transform of mono audio with a Hann window. Long audio uses a
 * wider hop so the result has at most `maximumColumns` columns.
 */
export function computeSpectrogram(
  samples: Float32Array,
  sampleRate: number,
  windowSize: number,
  maximumColumns: number,
): Spectrogram {
  const hann = createHannWindow(windowSize);
  const windowGain = hann.reduce(function sum(total, value) {
    return total + value;
  }, 0);
  const binCount = windowSize / 2 + 1;
  const span = Math.max(0, samples.length - windowSize);
  const hop = Math.max(
    Math.floor(windowSize / 4),
    Math.ceil(span / Math.max(1, maximumColumns - 1)),
    1,
  );
  const columnCount = Math.max(1, Math.floor(span / hop) + 1);
  const decibels = new Float32Array(columnCount * binCount);
  const pitches = new Float32Array(columnCount);
  const real = new Float64Array(windowSize);
  const imaginary = new Float64Array(windowSize);
  const magnitudes = new Float64Array(binCount);
  for (let column = 0; column < columnCount; column += 1) {
    const start = column * hop;
    for (let index = 0; index < windowSize; index += 1) {
      real[index] = (samples[start + index] ?? 0) * (hann[index] ?? 0);
      imaginary[index] = 0;
    }
    fft(real, imaginary);
    let loudest = silenceFloor;
    for (let bin = 0; bin < binCount; bin += 1) {
      const magnitude = (2 * Math.hypot(real[bin] ?? 0, imaginary[bin] ?? 0)) / windowGain;
      magnitudes[bin] = magnitude;
      const level =
        magnitude > 0 ? Math.max(silenceFloor, 20 * Math.log10(magnitude)) : silenceFloor;
      decibels[column * binCount + bin] = level;
      if (level > loudest) loudest = level;
    }
    pitches[column] =
      loudest > pitchThresholdDecibels ? dominantFrequency(magnitudes, sampleRate, windowSize) : 0;
  }
  return {
    binCount,
    columnCount,
    decibels,
    pitches,
    sampleRate,
    secondsPerColumn: hop / sampleRate,
    windowSize,
  };
}
