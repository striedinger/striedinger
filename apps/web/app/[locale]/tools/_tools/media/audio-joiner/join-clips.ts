import type { AudioClip } from "../shared/audio-clip";

import { decibelsToGain, mixToMono } from "../shared/audio-clip";
import { resampleChannel } from "../shared/resample";

export type JoinTransition = "gap" | "crossfade";

export interface JoinSettings {
  channelCount: 1 | 2;
  /** Matches every clip's average loudness before joining. */
  normalizeLoudness: boolean;
  sampleRate: number;
  /** Silence between clips, or how long neighbors overlap, in seconds. */
  seconds: number;
  transition: JoinTransition;
}

const targetRmsDecibels = -18;
const peakCeiling = 0.98;

function conformChannels(channels: readonly Float32Array[], channelCount: 1 | 2) {
  if (channelCount === 1) return [mixToMono(channels)];
  const left = channels[0] ?? new Float32Array(0);
  return [left, channels[1] ?? left];
}

function measureRms(channels: readonly Float32Array[]) {
  let sum = 0;
  let count = 0;
  for (const channel of channels) {
    for (const value of channel) sum += value * value;
    count += channel.length;
  }
  return count === 0 ? 0 : Math.sqrt(sum / count);
}

/**
 * Joins clips in order into one clip at the chosen rate and channel count, with silence
 * between them or an equal-power crossfade where they overlap.
 */
export function joinClips(clips: readonly AudioClip[], settings: JoinSettings): AudioClip {
  const target = decibelsToGain(targetRmsDecibels);
  const prepared = clips.map(function prepareClip(clip) {
    const channels = conformChannels(clip.channels, settings.channelCount).map(
      function resample(channel) {
        return clip.sampleRate === settings.sampleRate
          ? channel.slice()
          : resampleChannel(channel, settings.sampleRate / clip.sampleRate);
      },
    );
    if (settings.normalizeLoudness) {
      const rms = measureRms(channels);
      const gain = rms > 0 ? target / rms : 1;
      for (const channel of channels) {
        for (let index = 0; index < channel.length; index += 1)
          channel[index] = (channel[index] ?? 0) * gain;
      }
    }
    return channels;
  });
  const requested = Math.max(0, Math.round(settings.seconds * settings.sampleRate));
  const overlaps = prepared.slice(1).map(function overlapFor(channels, index) {
    if (settings.transition === "gap") return -requested;
    const previousLength = prepared[index]?.[0]?.length ?? 0;
    return Math.min(
      requested,
      Math.floor(previousLength / 2),
      Math.floor((channels[0]?.length ?? 0) / 2),
    );
  });
  let totalLength = 0;
  for (const [index, channels] of prepared.entries()) {
    totalLength += (channels[0]?.length ?? 0) - (index > 0 ? (overlaps[index - 1] ?? 0) : 0);
  }
  const output = Array.from({ length: settings.channelCount }, function createChannel() {
    return new Float32Array(Math.max(0, totalLength));
  });
  let position = 0;
  for (const [clipIndex, channels] of prepared.entries()) {
    const length = channels[0]?.length ?? 0;
    const fadeInLength = clipIndex > 0 ? Math.max(0, overlaps[clipIndex - 1] ?? 0) : 0;
    const fadeOutLength = Math.max(0, overlaps[clipIndex] ?? 0);
    position -= clipIndex > 0 ? (overlaps[clipIndex - 1] ?? 0) : 0;
    for (const [channelIndex, channel] of channels.entries()) {
      const destination = output[channelIndex];
      if (!destination) continue;
      for (let index = 0; index < length; index += 1) {
        let gain = 1;
        if (index < fadeInLength) gain *= Math.sin((Math.PI / 2) * (index / fadeInLength));
        const fromEnd = length - 1 - index;
        if (fromEnd < fadeOutLength) gain *= Math.sin((Math.PI / 2) * (fromEnd / fadeOutLength));
        const at = position + index;
        destination[at] = (destination[at] ?? 0) + (channel[index] ?? 0) * gain;
      }
    }
    position += length;
  }
  if (settings.normalizeLoudness) {
    let peak = 0;
    for (const channel of output)
      for (const value of channel) peak = Math.max(peak, Math.abs(value));
    if (peak > peakCeiling) {
      const scale = peakCeiling / peak;
      for (const channel of output) {
        for (let index = 0; index < channel.length; index += 1)
          channel[index] = (channel[index] ?? 0) * scale;
      }
    }
  }
  return { channels: output, sampleRate: settings.sampleRate };
}
