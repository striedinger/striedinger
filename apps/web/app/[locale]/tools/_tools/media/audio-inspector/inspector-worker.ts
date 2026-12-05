/// <reference lib="webworker" />

import type { LoudnessStats } from "./loudness";

import { measureLoudness } from "./loudness";

export interface InspectorRequest {
  channels: Float32Array[];
  id: number;
  levelCount: number;
  sampleRate: number;
}

export type InspectorReply =
  | { id: number; levels: Float32Array; loudness: LoudnessStats }
  | { error: true; id: number };

/** The loudest absolute sample in each of `count` equal spans, across all channels. */
function measureLevels(channels: readonly Float32Array[], count: number) {
  const length = channels[0]?.length ?? 0;
  const levels = new Float32Array(count);
  for (let bucket = 0; bucket < count; bucket += 1) {
    const start = Math.floor((bucket * length) / count);
    const end = Math.max(start + 1, Math.floor(((bucket + 1) * length) / count));
    let level = 0;
    for (const channel of channels) {
      for (let index = start; index < end && index < length; index += 1) {
        level = Math.max(level, Math.abs(channel[index] ?? 0));
      }
    }
    levels[bucket] = level;
  }
  return levels;
}

self.addEventListener("message", function handleRequest(event: MessageEvent<InspectorRequest>) {
  const { channels, id, levelCount, sampleRate } = event.data;
  try {
    const levels = measureLevels(channels, levelCount);
    const reply: InspectorReply = { id, levels, loudness: measureLoudness(channels, sampleRate) };
    self.postMessage(reply, [levels.buffer]);
  } catch {
    const reply: InspectorReply = { error: true, id };
    self.postMessage(reply);
  }
});
