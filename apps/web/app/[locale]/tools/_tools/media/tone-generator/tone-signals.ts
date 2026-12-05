import type { AudioClip } from "../shared/audio-clip";

export const toneWaveforms = ["sine", "square", "sawtooth", "triangle"] as const;
export type ToneWaveform = (typeof toneWaveforms)[number];

export type ToneChannel = "both" | "left" | "right";
export type SweepScale = "linear" | "logarithmic";

export const minimumFrequency = 20;
export const maximumFrequency = 20_000;

/** Ramps at the start and end of every rendered tone so it never clicks. */
const rampSeconds = 0.01;

/** Maps a slider position from 0 to 1 onto 20 Hz–20 kHz evenly in octaves. */
export function sliderToFrequency(position: number) {
  const clamped = Math.min(1, Math.max(0, position));
  return minimumFrequency * (maximumFrequency / minimumFrequency) ** clamped;
}

/** The slider position from 0 to 1 for a frequency; the inverse of `sliderToFrequency`. */
export function frequencyToSlider(frequency: number) {
  const clamped = Math.min(maximumFrequency, Math.max(minimumFrequency, frequency));
  return Math.log(clamped / minimumFrequency) / Math.log(maximumFrequency / minimumFrequency);
}

/** The frequency of a MIDI note with A4 (note 69) at 440 Hz. */
export function midiNoteFrequency(note: number) {
  return 440 * 2 ** ((note - 69) / 12);
}

/** One cycle of a waveform sampled at `phase`, measured in cycles from 0 to 1. */
export function waveformSample(waveform: ToneWaveform, phase: number) {
  const cycle = phase - Math.floor(phase);
  switch (waveform) {
    case "sine":
      return Math.sin(2 * Math.PI * cycle);
    case "square":
      return cycle < 0.5 ? 1 : -1;
    case "sawtooth":
      return 2 * cycle - 1;
    case "triangle":
      return cycle < 0.5 ? 4 * cycle - 1 : 3 - 4 * cycle;
  }
}

/** The swept frequency at `progress` (0 to 1) through a sweep. */
export function sweepFrequencyAt(start: number, end: number, progress: number, scale: SweepScale) {
  const clamped = Math.min(1, Math.max(0, progress));
  return scale === "linear" ? start + (end - start) * clamped : start * (end / start) ** clamped;
}

function envelopeAt(index: number, length: number, rampLength: number) {
  if (index < rampLength) return index / rampLength;
  const fromEnd = length - 1 - index;
  return fromEnd < rampLength ? fromEnd / rampLength : 1;
}

interface RenderOptions {
  sampleRate: number;
  seconds: number;
  volume: number;
}

/**
 * Renders a signal whose frequency may change over time by accumulating phase, so frequency
 * changes stay continuous, with short ramps at both ends.
 */
function renderChannel(
  { sampleRate, seconds, volume }: RenderOptions,
  waveform: ToneWaveform,
  frequencyAt: (time: number) => number,
) {
  const length = Math.max(1, Math.round(seconds * sampleRate));
  const rampLength = Math.max(
    1,
    Math.min(Math.floor(length / 2), Math.round(rampSeconds * sampleRate)),
  );
  const samples = new Float32Array(length);
  let phase = 0;
  for (let index = 0; index < length; index += 1) {
    samples[index] =
      volume * envelopeAt(index, length, rampLength) * waveformSample(waveform, phase);
    phase += frequencyAt(index / sampleRate) / sampleRate;
  }
  return samples;
}

function placeInChannels(samples: Float32Array, channel: ToneChannel) {
  const silent = new Float32Array(samples.length);
  if (channel === "left") return [samples, silent];
  if (channel === "right") return [silent, samples];
  return [samples, samples.slice()];
}

/** A steady tone. */
export function renderTone(
  options: RenderOptions & { channel: ToneChannel; frequency: number; waveform: ToneWaveform },
): AudioClip {
  const samples = renderChannel(options, options.waveform, function constantFrequency() {
    return options.frequency;
  });
  return { channels: placeInChannels(samples, options.channel), sampleRate: options.sampleRate };
}

/** A tone gliding from one frequency to another over the whole length. */
export function renderSweep(
  options: RenderOptions & {
    channel: ToneChannel;
    end: number;
    scale: SweepScale;
    start: number;
    waveform: ToneWaveform;
  },
): AudioClip {
  const samples = renderChannel(options, options.waveform, function sweptFrequency(time) {
    return sweepFrequencyAt(options.start, options.end, time / options.seconds, options.scale);
  });
  return { channels: placeInChannels(samples, options.channel), sampleRate: options.sampleRate };
}

/** The two ear frequencies of a binaural beat: the base on the left, base plus beat on the right. */
export function binauralFrequencies(base: number, beat: number) {
  return { left: base, right: base + beat };
}

/** Sine tones a few hertz apart in each ear, which the brain hears as a slow beat. */
export function renderBinaural(options: RenderOptions & { base: number; beat: number }): AudioClip {
  const { left, right } = binauralFrequencies(options.base, options.beat);
  return {
    channels: [
      renderChannel(options, "sine", function leftFrequency() {
        return left;
      }),
      renderChannel(options, "sine", function rightFrequency() {
        return right;
      }),
    ],
    sampleRate: options.sampleRate,
  };
}

export const dtmfKeys = [
  "1",
  "2",
  "3",
  "A",
  "4",
  "5",
  "6",
  "B",
  "7",
  "8",
  "9",
  "C",
  "*",
  "0",
  "#",
  "D",
] as const;
export type DtmfKey = (typeof dtmfKeys)[number];

const dtmfRows = [697, 770, 852, 941] as const;
const dtmfColumns = [1209, 1336, 1477, 1633] as const;

/** The low (row) and high (column) frequencies of a telephone keypad key. */
export function dtmfFrequencies(key: DtmfKey) {
  const index = dtmfKeys.indexOf(key);
  return { high: dtmfColumns[index % 4] ?? 0, low: dtmfRows[Math.floor(index / 4)] ?? 0 };
}

/** Keeps the characters of a phone number that have DTMF tones. */
export function parseDtmfSequence(text: string): DtmfKey[] {
  return Array.from(text.toUpperCase()).filter(function isDtmfKey(character): character is DtmfKey {
    return (dtmfKeys as readonly string[]).includes(character);
  });
}

/** Renders each key's two tones for `toneSeconds`, separated by `gapSeconds` of silence. */
export function renderDtmf({
  gapSeconds,
  keys,
  sampleRate,
  toneSeconds,
  volume,
}: {
  gapSeconds: number;
  keys: readonly DtmfKey[];
  sampleRate: number;
  toneSeconds: number;
  volume: number;
}): AudioClip {
  const toneLength = Math.max(1, Math.round(toneSeconds * sampleRate));
  const gapLength = Math.max(0, Math.round(gapSeconds * sampleRate));
  const samples = new Float32Array(
    Math.max(1, keys.length * toneLength + Math.max(0, keys.length - 1) * gapLength),
  );
  for (const [position, key] of keys.entries()) {
    const { high, low } = dtmfFrequencies(key);
    const lowSamples = renderChannel(
      { sampleRate, seconds: toneSeconds, volume: volume / 2 },
      "sine",
      function lowTone() {
        return low;
      },
    );
    const highSamples = renderChannel(
      { sampleRate, seconds: toneSeconds, volume: volume / 2 },
      "sine",
      function highTone() {
        return high;
      },
    );
    const offset = position * (toneLength + gapLength);
    for (let index = 0; index < toneLength; index += 1) {
      samples[offset + index] = (lowSamples[index] ?? 0) + (highSamples[index] ?? 0);
    }
  }
  return { channels: [samples], sampleRate };
}
