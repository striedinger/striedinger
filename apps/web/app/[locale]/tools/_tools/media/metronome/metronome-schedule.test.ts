import { describe, expect, it } from "vitest";

import type { MetronomeSettings } from "./metronome-schedule";

import { beatAccents, scheduleTicks, tapTempo } from "./metronome-schedule";

const fourFour: MetronomeSettings = {
  accentFirstBeat: true,
  bpm: 120,
  subdivision: 1,
  timeSignature: "4/4",
};

function kinds(ticks: readonly { kind: string }[]) {
  return ticks.map(function selectKind(tick) {
    return tick.kind;
  });
}

function times(ticks: readonly { time: number }[]) {
  return ticks.map(function selectTime(tick) {
    return tick.time;
  });
}

describe("scheduleTicks", function () {
  it("places beats half a second apart at 120 BPM with an accented downbeat", function () {
    const { ticks } = scheduleTicks(fourFour, { index: 0, time: 1 }, 3.4);
    expect(times(ticks)).toEqual([1, 1.5, 2, 2.5, 3]);
    expect(kinds(ticks)).toEqual(["accent", "beat", "beat", "beat", "accent"]);
  });

  it("continues where it stopped without drifting", function () {
    const first = scheduleTicks(fourFour, { index: 0, time: 0 }, 0.1);
    const second = scheduleTicks(fourFour, first.position, 2.1);
    expect(times(second.ticks)).toEqual([0.5, 1, 1.5, 2]);
    expect(second.ticks[3]).toMatchObject({ beat: 0 });
  });

  it("splits beats into subdivisions", function () {
    const { ticks } = scheduleTicks(
      { ...fourFour, bpm: 60, subdivision: 3, timeSignature: "2/4" },
      { index: 0, time: 0 },
      2,
    );
    expect(kinds(ticks)).toEqual([
      "accent",
      "subdivision",
      "subdivision",
      "beat",
      "subdivision",
      "subdivision",
    ]);
    expect(times(ticks)[4]).toBeCloseTo(4 / 3, 9);
  });
});

describe("beatAccents", function () {
  it("groups compound and odd meters", function () {
    expect(beatAccents("6/8", true)).toEqual([
      "accent",
      "beat",
      "beat",
      "secondary",
      "beat",
      "beat",
    ]);
    expect(beatAccents("7/8", true)).toEqual([
      "accent",
      "beat",
      "secondary",
      "beat",
      "secondary",
      "beat",
      "beat",
    ]);
    expect(beatAccents("3/4", false)).toEqual(["beat", "beat", "beat"]);
  });
});

describe("tapTempo", function () {
  it("averages recent taps", function () {
    expect(tapTempo([0, 500, 1000, 1500])).toBe(120);
    expect(tapTempo([0, 1000])).toBe(60);
  });

  it("starts over after a long pause and needs two taps", function () {
    expect(tapTempo([0, 500, 5000, 5400])).toBe(150);
    expect(tapTempo([1000])).toBeNull();
  });
});
