import { describe, expect, it } from "vitest";

import {
  formatOffset,
  getTimeZoneOffsetMinutes,
  getZonedParts,
  zonedTimeToEpoch,
} from "./zoned-time";

describe("zoned time", function () {
  it("reads wall-clock parts and offsets across daylight saving time", function () {
    const winter = Date.UTC(2026, 0, 15, 12, 0, 0);
    const summer = Date.UTC(2026, 6, 15, 12, 0, 0);
    expect(getZonedParts(winter, "America/New_York")).toMatchObject({ hour: 7, weekday: 4 });
    expect(getTimeZoneOffsetMinutes(winter, "America/New_York")).toBe(-300);
    expect(getTimeZoneOffsetMinutes(summer, "America/New_York")).toBe(-240);
    expect(getTimeZoneOffsetMinutes(summer, "Asia/Kolkata")).toBe(330);
    expect(formatOffset(330)).toBe("+05:30");
    expect(formatOffset(-240, "")).toBe("-0400");
  });

  it("converts wall-clock times to instants, flagging skipped times", function () {
    expect(
      zonedTimeToEpoch(
        { year: 2026, month: 7, day: 15, hour: 8, minute: 0, second: 0 },
        "America/New_York",
      ),
    ).toEqual({ epochMilliseconds: Date.UTC(2026, 6, 15, 12), exists: true });

    const skipped = zonedTimeToEpoch(
      { year: 2026, month: 3, day: 8, hour: 2, minute: 30, second: 0 },
      "America/New_York",
    );
    expect(skipped.exists).toBe(false);

    const repeated = zonedTimeToEpoch(
      { year: 2026, month: 11, day: 1, hour: 1, minute: 30, second: 0 },
      "America/New_York",
    );
    expect(repeated).toEqual({ epochMilliseconds: Date.UTC(2026, 10, 1, 5, 30), exists: true });
  });
});
