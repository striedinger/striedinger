import { describe, expect, it } from "vitest";

import {
  findLapExtremes,
  formatCountdown,
  formatStopwatch,
  getNextPomodoroPhase,
  splitSpan,
} from "./timer-math";

describe("timer formatting", function () {
  it("shows stopwatch hundredths and adds hours when needed", function () {
    expect(formatStopwatch(61_234)).toBe("01:01.23");
    expect(formatStopwatch(3_723_450)).toBe("1:02:03.45");
  });

  it("rounds countdowns up so zero appears only when time is up", function () {
    expect(formatCountdown(59_001)).toBe("01:00");
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(3_600_000)).toBe("1:00:00");
  });

  it("splits spans into days, hours, minutes, and seconds", function () {
    expect(splitSpan(-90_061_000)).toEqual({ days: 1, hours: 1, minutes: 1, seconds: 1 });
  });
});

describe("laps and Pomodoro", function () {
  it("finds the best and worst laps", function () {
    expect(findLapExtremes([3_000, 2_500, 4_000])).toEqual({ best: 1, worst: 2 });
    expect(findLapExtremes([3_000])).toEqual({ best: -1, worst: -1 });
  });

  it("takes a long break after every fourth focus session", function () {
    expect(getNextPomodoroPhase("focus", 1, 4)).toBe("shortBreak");
    expect(getNextPomodoroPhase("focus", 4, 4)).toBe("longBreak");
    expect(getNextPomodoroPhase("longBreak", 4, 4)).toBe("focus");
  });
});
