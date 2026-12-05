import { describe, expect, it } from "vitest";

import { formatTime } from "./format-time";

describe("formatTime", function () {
  it("shows minutes, seconds, and tenths", function () {
    expect(formatTime(0)).toBe("0:00.0");
    expect(formatTime(75.46)).toBe("1:15.4");
    expect(formatTime(75.46, false)).toBe("1:15");
  });

  it("switches to hours for long media", function () {
    expect(formatTime(3725)).toBe("1:02:05");
  });
});
