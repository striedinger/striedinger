import { describe, expect, it } from "vitest";

import {
  formatUtcOffset,
  getZoneOffsetMinutes,
  toLocalDateTimeValue,
  zonedDateTimeToEpoch,
} from "./time-zone-math";

describe("time zone math", function () {
  it("reads offsets including daylight saving time and half hours", function () {
    expect(getZoneOffsetMinutes("America/New_York", Date.UTC(2024, 0, 15))).toBe(-300);
    expect(getZoneOffsetMinutes("America/New_York", Date.UTC(2024, 6, 15))).toBe(-240);
    expect(getZoneOffsetMinutes("Asia/Kolkata", Date.UTC(2024, 6, 15))).toBe(330);
  });

  it("converts a wall-clock time in a zone to an instant and back", function () {
    expect(zonedDateTimeToEpoch("2024-03-10T03:30", "America/New_York")).toBe(
      Date.UTC(2024, 2, 10, 7, 30),
    );
    expect(toLocalDateTimeValue("Asia/Tokyo", Date.UTC(2024, 2, 10, 7, 30))).toBe(
      "2024-03-10T16:30",
    );
  });

  it("formats offsets", function () {
    expect(formatUtcOffset(330)).toBe("UTC+5:30");
    expect(formatUtcOffset(-180)).toBe("UTC−3");
    expect(formatUtcOffset(0)).toBe("UTC");
  });
});
