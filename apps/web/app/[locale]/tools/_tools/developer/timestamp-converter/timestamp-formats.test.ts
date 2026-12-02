import { describe, expect, it } from "vitest";

import {
  formatTimestamp,
  getIsoWeekDate,
  getRelativeTime,
  parseTimestamp,
  toDateTimeLocalValue,
} from "./timestamp-formats";

const instant = Date.UTC(2026, 11, 2, 15, 4, 5, 123);

describe("parseTimestamp", function () {
  it("guesses the unit of Unix timestamps from their digit count", function () {
    expect(parseTimestamp("1764687845", "auto", "UTC")).toEqual({
      detected: "seconds",
      epochMilliseconds: 1_764_687_845_000,
    });
    expect(parseTimestamp("1764687845123", "auto", "UTC")?.detected).toBe("milliseconds");
    expect(parseTimestamp("1764687845123456", "auto", "UTC")).toEqual({
      detected: "microseconds",
      epochMilliseconds: 1_764_687_845_123.456,
    });
    expect(parseTimestamp("1764687845123456789", "auto", "UTC")?.detected).toBe("nanoseconds");
    expect(parseTimestamp("1764687845", "milliseconds", "UTC")?.epochMilliseconds).toBe(
      1_764_687_845,
    );
    expect(parseTimestamp("-86400", "auto", "UTC")?.epochMilliseconds).toBe(-86_400_000);
  });

  it("reads ISO 8601 with offsets, and without them in the chosen zone", function () {
    expect(parseTimestamp("2026-12-02T15:04:05.123Z", "auto", "Asia/Tokyo")).toEqual({
      detected: "iso-8601",
      epochMilliseconds: instant,
    });
    expect(parseTimestamp("2026-12-02T16:04:05.123+01:00", "auto", "UTC")?.epochMilliseconds).toBe(
      instant,
    );
    expect(parseTimestamp("2026-12-02 10:04:05.123", "auto", "America/New_York")).toEqual({
      detected: "iso-8601",
      epochMilliseconds: instant,
    });
    expect(parseTimestamp("2026-12-02", "auto", "UTC")?.epochMilliseconds).toBe(
      Date.UTC(2026, 11, 2),
    );
  });

  it("reads RFC 2822 and other date text, and rejects nonsense", function () {
    expect(parseTimestamp("Wed, 02 Dec 2026 15:04:05 +0000", "auto", "UTC")).toEqual({
      detected: "rfc-2822",
      epochMilliseconds: instant - 123,
    });
    expect(parseTimestamp("December 2, 2026 15:04:05 UTC", "auto", "UTC")?.detected).toBe(
      "date-text",
    );
    expect(parseTimestamp("not a date", "auto", "UTC")).toBeNull();
    expect(parseTimestamp("2026-13-01", "auto", "UTC")).toBeNull();
  });
});

describe("formatTimestamp", function () {
  it("writes the instant in every format, in the chosen zone", function () {
    expect(formatTimestamp(instant, "Asia/Kolkata")).toEqual({
      dayOfYear: 336,
      excelSerial: "46358.857004",
      httpDate: "Wed, 02 Dec 2026 15:04:05 GMT",
      iso: "2026-12-02T20:34:05.123+05:30",
      isoUtc: "2026-12-02T15:04:05.123Z",
      isoWeek: "2026-W49-3",
      rfc2822: "Wed, 02 Dec 2026 20:34:05 +0530",
      rfc3339: "2026-12-02T20:34:05.123+05:30",
      sql: "2026-12-02 20:34:05.123",
      unixMicroseconds: "1796223845123000",
      unixMilliseconds: "1796223845123",
      unixNanoseconds: "1796223845123000000",
      unixSeconds: "1796223845",
    });
    expect(formatTimestamp(Date.UTC(2026, 0, 1), "UTC").rfc3339).toBe("2026-01-01T00:00:00Z");
  });

  it("numbers ISO weeks across year boundaries", function () {
    expect(getIsoWeekDate(2027, 1, 1)).toBe("2026-W53-5");
    expect(getIsoWeekDate(2024, 12, 30)).toBe("2025-W01-1");
  });

  it("picks the largest whole unit for relative time", function () {
    expect(getRelativeTime(instant - 3 * 86_400_000, instant)).toEqual({ unit: "day", value: -3 });
    expect(getRelativeTime(instant + 90_000, instant)).toEqual({ unit: "minute", value: 2 });
    expect(getRelativeTime(instant, instant)).toEqual({ unit: "second", value: 0 });
  });

  it("fills the date picker with wall-clock time", function () {
    expect(toDateTimeLocalValue(instant, "America/New_York")).toBe("2026-12-02T10:04:05");
  });
});
