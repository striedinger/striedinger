import { describe, expect, it } from "vitest";

import {
  addToClockTime,
  formatClockDuration,
  formatIsoDuration,
  parseClockTime,
  parseDuration,
  timeBetween,
} from "./time-math";

function clockTime(value: string) {
  const seconds = parseClockTime(value);
  if (seconds === undefined) throw new Error(`Invalid test time ${value}`);
  return seconds;
}

describe("parseDuration", function () {
  it("reads unit, clock, ISO 8601, and bare minute durations", function () {
    expect(parseDuration("1h 30m")).toBe(5_400);
    expect(parseDuration("1h30m15s")).toBe(5_415);
    expect(parseDuration("1.5 hours")).toBe(5_400);
    expect(parseDuration("2:20:00")).toBe(8_400);
    expect(parseDuration("2:20")).toBe(8_400);
    expect(parseDuration("PT1H30M")).toBe(5_400);
    expect(parseDuration("P1DT2H")).toBe(93_600);
    expect(parseDuration("45")).toBe(2_700);
    expect(parseDuration("-0:45")).toBe(-2_700);
  });

  it("rejects text that is not a duration", function () {
    expect(parseDuration("")).toBeUndefined();
    expect(parseDuration("1h banana")).toBeUndefined();
    expect(parseDuration("PT")).toBeUndefined();
    expect(parseDuration("2:75")).toBeUndefined();
  });
});

describe("formatting", function () {
  it("formats durations as h:mm:ss and ISO 8601", function () {
    expect(formatClockDuration(93_600)).toBe("26:00:00");
    expect(formatClockDuration(-3_909)).toBe("-1:05:09");
    expect(formatClockDuration(1.5)).toBe("0:00:01.5");
    expect(formatIsoDuration(5_400)).toBe("PT1H30M");
    expect(formatIsoDuration(0)).toBe("PT0S");
    expect(formatIsoDuration(-61)).toBe("-PT1M1S");
  });
});

describe("clock times", function () {
  it("wraps overnight spans and reports day changes", function () {
    const start = clockTime("22:30");
    const end = clockTime("06:15");
    expect(timeBetween(start, end)).toEqual({ seconds: 27_900, overnight: true });
    expect(addToClockTime(start, 7_200)).toEqual({ timeSeconds: 1_800, dayOffset: 1 });
    expect(addToClockTime(clockTime("01:00"), -7_200)).toEqual({
      timeSeconds: 82_800,
      dayOffset: -1,
    });
    expect(parseClockTime("24:00")).toBeUndefined();
  });
});
