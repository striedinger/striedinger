import type { AudioClip } from "../shared/audio-clip";

export const toneWaveforms = ["sine", "square", "sawtooth", "triangle"] as const;
export type ToneWaveform = (typeof toneWaveforms)[number];

export type ToneChannel = "both" | "left" | "right";
export type SweepScale = "linear" | "logarithmic";

export const minimumFrequency = 20;
export const maximumFrequency = 20_000;

const rampSeconds = 0.01;

export function sliderToFrequency(position: number) {
  const clamped = Math.min(1, Math.max(0, position));
  return minimumFrequency * (maximumFrequency / minimumFrequency) ** clamped;
}

export function frequencyToSlider(frequency: number) {
  const clamped = Math.min(maximumFrequency, Math.max(minimumFrequency, frequency));
  return Math.log(clamped / minimumFrequency) / Math.log(maximumFrequency / minimumFrequency);
}

export function midiNoteFrequency(note: number) {
  return 440 * 2 ** ((note - 69) / 12);
}

function waveformSample(waveform: ToneWaveform, phase: number) {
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
    default:
      throw new RangeError("Unexpected waveform");
  }
}

function sweepFrequencyAt(start: number, end: number, progress: number, scale: SweepScale) {
  const clamped = Math.min(1, Math.max(0, progress));
  return scale === "linear" ? start + (end - start) * clamped : start * (end / start) ** clamped;
}

function envelopeAt(index: number, length: number, rampLength: number) {
  if (index < rampLength) return index / rampLength;
  const fromEnd = length - 1 - index;
  return fromEnd < rampLength ? fromEnd / rampLength : 1;
}

interface RenderOptions {
  readonly sampleRate: number;
  readonly seconds: number;
  readonly volume: number;
}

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

function placeInChannels(samples: Readonly<Float32Array>, channel: ToneChannel) {
  const silent = new Float32Array(samples.length);
  if (channel === "left") return [samples, silent];
  if (channel === "right") return [silent, samples];
  return [samples, samples.slice()];
}

export function renderTone(
  options: RenderOptions & {
    readonly channel: ToneChannel;
    readonly frequency: number;
    readonly waveform: ToneWaveform;
  },
): AudioClip {
  const samples = renderChannel(options, options.waveform, function constantFrequency() {
    return options.frequency;
  });
  return { channels: placeInChannels(samples, options.channel), sampleRate: options.sampleRate };
}

export function renderSweep(
  options: RenderOptions & {
    readonly channel: ToneChannel;
    readonly end: number;
    readonly scale: SweepScale;
    readonly start: number;
    readonly waveform: ToneWaveform;
  },
): AudioClip {
  const samples = renderChannel(options, options.waveform, function sweptFrequency(time) {
    return sweepFrequencyAt(options.start, options.end, time / options.seconds, options.scale);
  });
  return { channels: placeInChannels(samples, options.channel), sampleRate: options.sampleRate };
}

export function binauralFrequencies(base: number, beat: number) {
  return { left: base, right: base + beat };
}

export function renderBinaural(
  options: RenderOptions & { readonly base: number; readonly beat: number },
): AudioClip {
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

export function dtmfFrequencies(key: DtmfKey) {
  const index = dtmfKeys.indexOf(key);
  return { high: dtmfColumns[index % 4] ?? 0, low: dtmfRows[Math.floor(index / 4)] ?? 0 };
}

export function parseDtmfSequence(text: string): DtmfKey[] {
  return Array.from(text.toUpperCase()).filter(function isDtmfKey(character): character is DtmfKey {
    return (dtmfKeys as readonly string[]).includes(character);
  });
}

export function renderDtmf({
  gapSeconds,
  keys,
  sampleRate,
  toneSeconds,
  volume,
}: {
  readonly gapSeconds: number;
  readonly keys: readonly DtmfKey[];
  readonly sampleRate: number;
  readonly toneSeconds: number;
  readonly volume: number;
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
