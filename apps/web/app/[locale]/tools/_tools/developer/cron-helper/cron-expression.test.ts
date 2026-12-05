import { describe, expect, it } from "vitest";

import { getNextCronRuns, parseCron } from "./cron-expression";

function nextRuns(expression: string, after: number, timeZone: string, count = 3) {
  const parsed = parseCron(expression);
  if (!parsed.ok) throw new Error(parsed.error);
  return getNextCronRuns(parsed.schedule, after, timeZone, count).map(function toIso(time) {
    return new Date(time).toISOString();
  });
}

const start = Date.UTC(2026, 11, 2, 10, 7, 30);

describe("parseCron", function () {
  it("reports the field and token of invalid expressions", function () {
    expect(parseCron("* * *")).toEqual({ ok: false, error: "field-count" });
    expect(parseCron("60 * * * *")).toEqual({
      ok: false,
      error: "out-of-range",
      field: "minute",
      token: "60",
    });
    expect(parseCron("*/0 * * * *")).toMatchObject({ error: "invalid-step", field: "minute" });
    expect(parseCron("* * * FOO *")).toMatchObject({ error: "invalid-value", field: "month" });
    expect(parseCron("@reboot")).toEqual({ ok: false, error: "unsupported-macro" });
    expect(parseCron("? * * * *")).toMatchObject({ ok: false, field: "minute" });
  });

  it("accepts names, macros, and six fields", function () {
    expect(parseCron("0 9 * JAN-MAR MON-FRI").ok).toBe(true);
    expect(parseCron("@weekly")).toMatchObject({
      ok: true,
      schedule: { fields: { minute: "0", hour: "0", "day-of-week": "0" } },
    });
    expect(parseCron("*/20 * * * * *")).toMatchObject({ ok: true, schedule: { hasSeconds: true } });
  });
});

describe("getNextCronRuns", function () {
  it("steps through minutes and seconds", function () {
    expect(nextRuns("*/15 * * * *", start, "UTC")).toEqual([
      "2026-12-02T10:15:00.000Z",
      "2026-12-02T10:30:00.000Z",
      "2026-12-02T10:45:00.000Z",
    ]);
    expect(nextRuns("*/20 * * * * *", start, "UTC")).toEqual([
      "2026-12-02T10:07:40.000Z",
      "2026-12-02T10:08:00.000Z",
      "2026-12-02T10:08:20.000Z",
    ]);
  });

  it("follows the wall clock of the time zone across daylight saving time", function () {
    expect(nextRuns("0 9 * * 1-5", Date.UTC(2026, 2, 5), "America/New_York", 4)).toEqual([
      "2026-03-05T14:00:00.000Z",
      "2026-03-06T14:00:00.000Z",
      "2026-03-09T13:00:00.000Z",
      "2026-03-10T13:00:00.000Z",
    ]);
  });

  it("skips wall-clock times that daylight saving time removes", function () {
    expect(nextRuns("30 2 * * *", Date.UTC(2026, 2, 7, 12), "America/New_York", 2)).toEqual([
      "2026-03-09T06:30:00.000Z",
      "2026-03-10T06:30:00.000Z",
    ]);
  });

  it("matches either day field when both are restricted", function () {
    expect(nextRuns("0 0 13 * FRI", Date.UTC(2026, 10, 1), "UTC", 3)).toEqual([
      "2026-11-06T00:00:00.000Z",
      "2026-11-13T00:00:00.000Z",
      "2026-11-20T00:00:00.000Z",
    ]);
  });

  it("supports the last day, nearest weekday, last weekday, and nth weekday", function () {
    expect(nextRuns("0 0 L * *", start, "UTC", 2)).toEqual([
      "2026-12-31T00:00:00.000Z",
      "2027-01-31T00:00:00.000Z",
    ]);
    expect(nextRuns("0 0 L-1 2 *", start, "UTC", 1)).toEqual(["2027-02-27T00:00:00.000Z"]);
    expect(nextRuns("0 0 1W * *", Date.UTC(2026, 6, 15), "UTC", 1)).toEqual([
      "2026-08-03T00:00:00.000Z",
    ]);
    expect(nextRuns("0 0 15W * *", Date.UTC(2026, 10, 1), "UTC", 1)).toEqual([
      "2026-11-16T00:00:00.000Z",
    ]);
    expect(nextRuns("0 0 LW * *", Date.UTC(2027, 0, 1), "UTC", 1)).toEqual([
      "2027-01-29T00:00:00.000Z",
    ]);
    expect(nextRuns("0 0 * * 5L", start, "UTC", 2)).toEqual([
      "2026-12-25T00:00:00.000Z",
      "2027-01-29T00:00:00.000Z",
    ]);
    expect(nextRuns("0 0 * * MON#2", start, "UTC", 2)).toEqual([
      "2026-12-14T00:00:00.000Z",
      "2027-01-11T00:00:00.000Z",
    ]);
  });

  it("finds rare dates and gives up on impossible ones", function () {
    expect(nextRuns("0 0 29 2 *", start, "UTC", 1)).toEqual(["2028-02-29T00:00:00.000Z"]);
    expect(nextRuns("0 0 30 2 *", start, "UTC", 1)).toEqual([]);
    expect(nextRuns("0 0 * * 7", start, "UTC", 1)).toEqual(["2026-12-06T00:00:00.000Z"]);
  });
});
