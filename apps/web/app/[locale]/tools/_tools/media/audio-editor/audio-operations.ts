import type { AudioClip } from "../shared/audio-clip";

import { decibelsToGain, mixToMono } from "../shared/audio-clip";
import { resampleChannels } from "../shared/resample";
import { timeStretch } from "../shared/wsola";

export const fadeCurves = ["linear", "exponential", "logarithmic", "s-curve"] as const;
export type FadeCurve = (typeof fadeCurves)[number];

export const channelModes = ["mono", "stereo", "swap", "left", "right"] as const;
export type ChannelMode = (typeof channelModes)[number];

export type AudioOperation =
  | { readonly kind: "trim" }
  | { readonly kind: "cut" }
  | { readonly decibels: number; readonly kind: "gain" }
  | { readonly curve: FadeCurve; readonly kind: "fade-in"; readonly seconds: number }
  | { readonly curve: FadeCurve; readonly kind: "fade-out"; readonly seconds: number }
  | { readonly kind: "normalize"; readonly peakDecibels: number }
  | { readonly kind: "reverse" }
  | { readonly factor: number; readonly kind: "speed" }
  | { readonly factor: number; readonly kind: "tempo" }
  | { readonly kind: "pitch"; readonly semitones: number }
  | {
      readonly kind: "remove-silence";
      readonly minimumSeconds: number;
      readonly paddingSeconds: number;
      readonly thresholdDecibels: number;
    }
  | { readonly kind: "channels"; readonly mode: ChannelMode };

export type AudioOperationKind = AudioOperation["kind"];

export interface FrameRange {
  readonly end: number;
  readonly start: number;
}

export function applyAudioOperation<ClipType extends AudioClip>(
  clip: Readonly<ClipType>,
  operation: AudioOperation,
  range: FrameRange,
) {
  const length = clip.channels[0]?.length ?? 0;
  const start = Math.max(0, Math.min(length, Math.round(range.start)));
  const end = Math.max(start, Math.min(length, Math.round(range.end)));
  if (operation.kind === "channels") {
    return { channels: remixChannels(clip.channels, operation.mode), sampleRate: clip.sampleRate };
  }
  if (operation.kind === "trim") {
    return {
      channels: clip.channels.map(function keepRange<ChannelType extends Float32Array>(
        channel: Readonly<ChannelType>,
      ) {
        return channel.slice(start, end);
      }),
      sampleRate: clip.sampleRate,
    };
  }
  const segments = clip.channels.map(function sliceRange<ChannelType extends Float32Array>(
    channel: Readonly<ChannelType>,
  ) {
    return channel.slice(start, end);
  });
  const processed =
    operation.kind === "cut"
      ? segments.map(function removeRange() {
          return new Float32Array(0);
        })
      : processSegments(segments, operation, clip.sampleRate);
  return {
    channels: clip.channels.map(function splice<ChannelType extends Float32Array>(
      channel: Readonly<ChannelType>,
      index: number,
    ) {
      const middle = processed[index] ?? new Float32Array(0);
      const result = new Float32Array(start + middle.length + (length - end));
      result.set(channel.subarray(0, start), 0);
      result.set(middle, start);
      result.set(channel.subarray(end), start + middle.length);
      return result;
    }),
    sampleRate: clip.sampleRate,
  };
}

function processSegments(
  segments: readonly Readonly<Float32Array>[],
  operation: Exclude<AudioOperation, { readonly kind: "channels" | "trim" | "cut" }>,
  sampleRate: number,
): readonly Float32Array[] {
  switch (operation.kind) {
    case "gain":
      return scale(segments, decibelsToGain(operation.decibels));
    case "normalize": {
      const peak = findPeak(segments);
      return peak > 0 ? scale(segments, decibelsToGain(operation.peakDecibels) / peak) : segments;
    }
    case "fade-in":
    case "fade-out":
      return fade(
        segments,
        operation.kind === "fade-in",
        operation.seconds * sampleRate,
        operation.curve,
      );
    case "reverse":
      return segments.map(function reverseChannel<ChannelType extends Float32Array>(
        channel: Readonly<ChannelType>,
      ) {
        return channel.toReversed();
      });
    case "speed":
      return resampleChannels(segments, 1 / operation.factor);
    case "tempo":
      return timeStretch(segments, operation.factor, sampleRate);
    case "pitch": {
      const ratio = 2 ** (operation.semitones / 12);
      const stretched = timeStretch(segments, 1 / ratio, sampleRate);
      const length = segments[0]?.length ?? 0;
      return resampleChannels(stretched, 1 / ratio).map(function matchLength<
        ChannelType extends Float32Array<ArrayBuffer>,
      >(channel: Readonly<ChannelType>) {
        if (channel.length === length) return channel;
        const exact = new Float32Array(length);
        exact.set(channel.subarray(0, length));
        return exact;
      });
    }
    case "remove-silence":
      return removeSilence(segments, sampleRate, operation);
    default:
      throw new RangeError("Unexpected kind");
  }
}

function scale(segments: readonly Readonly<Float32Array>[], gain: number) {
  for (const segment of segments) {
    const channel = segment.subarray();
    for (let index = 0; index < channel.length; index += 1)
      channel[index] = (channel[index] ?? 0) * gain;
  }
  return segments;
}

function findPeak(segments: readonly Readonly<Float32Array>[]) {
  let peak = 0;
  for (const segment of segments) {
    const channel = segment.subarray();
    for (const value of channel) peak = Math.max(peak, Math.abs(value));
  }
  return peak;
}

function fadeGain(progress: number, curve: FadeCurve) {
  const clamped = Math.min(1, Math.max(0, progress));
  switch (curve) {
    case "linear":
      return clamped;
    case "exponential":
      return clamped ** 3;
    case "logarithmic":
      return 1 - (1 - clamped) ** 3;
    case "s-curve":
      return 0.5 - 0.5 * Math.cos(Math.PI * clamped);
    default:
      throw new RangeError("Unexpected curve");
  }
}

function fade(
  segments: readonly Readonly<Float32Array>[],
  fadesIn: boolean,
  frames: number,
  curve: FadeCurve,
) {
  for (const segment of segments) {
    const channel = segment.subarray();
    const fadeLength = Math.min(channel.length, Math.max(1, Math.round(frames)));
    for (let step = 0; step < fadeLength; step += 1) {
      const gain = fadeGain(step / fadeLength, curve);
      const index = fadesIn ? step : channel.length - 1 - step;
      channel[index] = (channel[index] ?? 0) * gain;
    }
  }
  return segments;
}

const silenceWindowSeconds = 0.01;

function removeSilence(
  segments: readonly Readonly<Float32Array>[],
  sampleRate: number,
  {
    minimumSeconds,
    paddingSeconds,
    thresholdDecibels,
  }: {
    readonly minimumSeconds: number;
    readonly paddingSeconds: number;
    readonly thresholdDecibels: number;
  },
) {
  const mono = mixToMono(segments);
  const windowLength = Math.max(1, Math.round(silenceWindowSeconds * sampleRate));
  const threshold = decibelsToGain(thresholdDecibels);
  const windowCount = Math.ceil(mono.length / windowLength);
  const quiet: boolean[] = [];
  for (let windowIndex = 0; windowIndex < windowCount; windowIndex += 1) {
    const from = windowIndex * windowLength;
    const to = Math.min(mono.length, from + windowLength);
    let sum = 0;
    for (let index = from; index < to; index += 1) sum += (mono[index] ?? 0) ** 2;
    quiet.push(Math.sqrt(sum / Math.max(1, to - from)) < threshold);
  }
  const minimumFrames = minimumSeconds * sampleRate;
  const padding = Math.round(paddingSeconds * sampleRate);
  const removed: FrameRange[] = [];
  let runStart = -1;
  for (let windowIndex = 0; windowIndex <= windowCount; windowIndex += 1) {
    const isQuiet = windowIndex < windowCount && quiet[windowIndex] === true;
    if (isQuiet && runStart < 0) runStart = windowIndex;
    if (!isQuiet && runStart >= 0) {
      const from = runStart * windowLength;
      const to = Math.min(mono.length, windowIndex * windowLength);
      if (to - from >= minimumFrames) {
        const cutStart = from === 0 ? 0 : from + padding;
        const cutEnd = to >= mono.length ? mono.length : to - padding;
        if (cutEnd > cutStart) removed.push({ end: cutEnd, start: cutStart });
      }
      runStart = -1;
    }
  }
  if (removed.length === 0) return segments;
  const removedFrames = removed.reduce(function sumRemoved(total, cut) {
    return total + cut.end - cut.start;
  }, 0);
  return segments.map(function keepSound<ChannelType extends Float32Array>(
    channel: Readonly<ChannelType>,
  ) {
    const result = new Float32Array(channel.length - removedFrames);
    let readFrom = 0;
    let writeAt = 0;
    for (const cut of removed) {
      result.set(channel.subarray(readFrom, cut.start), writeAt);
      writeAt += cut.start - readFrom;
      readFrom = cut.end;
    }
    result.set(channel.subarray(readFrom), writeAt);
    return result;
  });
}

function copyChannel(channel: Readonly<Float32Array>) {
  return channel.slice();
}

function remixChannels(
  channels: readonly Readonly<Float32Array>[],
  mode: ChannelMode,
): readonly Float32Array[] {
  const left = channels[0] ?? new Float32Array(0);
  const right = channels[1] ?? left;
  switch (mode) {
    case "mono":
      return [mixToMono(channels).slice()];
    case "stereo":
      return channels.length >= 2
        ? channels.map(function mapCopyChannel(entryValue) {
            return copyChannel(entryValue);
          })
        : [left.slice(), left.slice()];
    case "swap":
      return channels.length >= 2
        ? [
            right.slice(),
            left.slice(),
            ...channels.slice(2).map(function mapCopyChannel(entryValue) {
              return copyChannel(entryValue);
            }),
          ]
        : [left.slice()];
    case "left":
      return [left.slice()];
    case "right":
      return [right.slice()];
    default:
      throw new RangeError("Unexpected mode");
  }
}
