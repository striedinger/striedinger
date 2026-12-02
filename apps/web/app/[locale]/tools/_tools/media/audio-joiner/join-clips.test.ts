import { describe, expect, it } from "vitest";

import type { AudioClip } from "../shared/audio-clip";
import type { JoinSettings } from "./join-clips";

import { joinClips } from "./join-clips";

function constantClip(seconds: number, value: number, sampleRate = 1000): AudioClip {
  return { channels: [new Float32Array(Math.round(seconds * sampleRate)).fill(value)], sampleRate };
}

const baseSettings: JoinSettings = {
  channelCount: 1,
  normalizeLoudness: false,
  sampleRate: 1000,
  seconds: 0,
  transition: "gap",
};

function firstChannel(clip: AudioClip) {
  const [channel] = clip.channels;
  if (!channel) throw new Error("Missing channel");
  return channel;
}

describe("joinClips", function () {
  it("puts silence between clips", function () {
    const joined = firstChannel(
      joinClips([constantClip(1, 0.5), constantClip(2, 0.25)], { ...baseSettings, seconds: 0.5 }),
    );
    expect(joined).toHaveLength(3500);
    expect(joined[999]).toBe(0.5);
    expect(joined[1200]).toBe(0);
    expect(joined[1500]).toBe(0.25);
  });

  it("overlaps neighbors for a crossfade, keeping constant power at the midpoint", function () {
    const joined = firstChannel(
      joinClips([constantClip(1, 0.5), constantClip(1, 0.5)], {
        ...baseSettings,
        seconds: 0.2,
        transition: "crossfade",
      }),
    );
    expect(joined).toHaveLength(1800);
    expect(joined[0]).toBe(0.5);
    expect(joined[900]).toBeCloseTo(0.5 * Math.SQRT2, 2);
  });

  it("resamples and upmixes to the output format", function () {
    const joined = joinClips([constantClip(1, 0.1, 500)], {
      ...baseSettings,
      channelCount: 2,
      sampleRate: 1000,
    });
    expect(joined.channels).toHaveLength(2);
    expect(firstChannel(joined)).toHaveLength(1000);
  });

  it("matches clip loudness when normalizing", function () {
    const joined = firstChannel(
      joinClips([constantClip(1, 0.01), constantClip(1, 0.3)], {
        ...baseSettings,
        normalizeLoudness: true,
      }),
    );
    expect(joined[500]).toBeCloseTo(Number(joined[1500]), 5);
  });
});
