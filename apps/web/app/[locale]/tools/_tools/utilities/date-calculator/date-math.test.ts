import { describe, expect, it } from "vitest";

import {
  addToDate,
  calculateAge,
  countBusinessDays,
  differenceBetween,
  getWeekDetails,
  parseDateList,
  parseIsoDate,
  toDayNumber,
  type CalendarDate,
} from "./date-math";

function date(value: string): CalendarDate {
  const parsed = parseIsoDate(value);
  if (!parsed) throw new Error(`Invalid test date ${value}`);
  return parsed;
}

const standardWeek = { weekendDays: new Set([0, 6]), holidays: new Set<number>() };

describe("parseIsoDate", function () {
  it("rejects impossible days", function () {
    expect(parseIsoDate("2023-02-29")).toBeUndefined();
    expect(parseIsoDate("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseIsoDate("2024-13-01")).toBeUndefined();
  });
});

describe("differenceBetween", function () {
  it("splits a span into years, months, and days", function () {
    expect(differenceBetween(date("2020-01-15"), date("2024-03-20"), false)).toEqual({
      sign: 1,
      years: 4,
      months: 2,
      days: 5,
      totalDays: 1526,
    });
  });

  it("counts the end date when asked and reports reversed spans", function () {
    expect(differenceBetween(date("2024-01-01"), date("2024-12-31"), true).totalDays).toBe(366);
    const reversed = differenceBetween(date("2024-03-01"), date("2024-02-01"), false);
    expect(reversed.sign).toBe(-1);
    expect(reversed.months).toBe(1);
    expect(reversed.totalDays).toBe(29);
  });
});

describe("business days", function () {
  it("skips weekends and holidays", function () {
    expect(
      countBusinessDays(date("2024-01-01"), date("2024-01-31"), true, standardWeek).businessDays,
    ).toBe(23);
    const { dayNumbers } = parseDateList("2024-01-01, 2024-01-15");
    const count = countBusinessDays(date("2024-01-01"), date("2024-01-31"), true, {
      ...standardWeek,
      holidays: dayNumbers,
    });
    expect(count).toEqual({ businessDays: 21, calendarDays: 31, holidays: 2, weekendDays: 8 });
  });

  it("supports other weekends", function () {
    const fridaySaturday = { weekendDays: new Set([5, 6]), holidays: new Set<number>() };
    expect(
      countBusinessDays(date("2024-01-05"), date("2024-01-07"), true, fridaySaturday).businessDays,
    ).toBe(1);
  });

  it("adds business days across a weekend in both directions", function () {
    const friday = date("2024-01-05");
    expect(addToDate(friday, 1, "businessDays", standardWeek)).toEqual(date("2024-01-08"));
    const monday = date("2024-01-08");
    expect(addToDate(monday, -1, "businessDays", standardWeek)).toEqual(date("2024-01-05"));
  });
});

describe("addToDate", function () {
  it("keeps month ends inside shorter months", function () {
    expect(addToDate(date("2024-01-31"), 1, "months", standardWeek)).toEqual(date("2024-02-29"));
    expect(addToDate(date("2024-02-29"), 1, "years", standardWeek)).toEqual(date("2025-02-28"));
    expect(addToDate(date("2024-03-10"), -2, "weeks", standardWeek)).toEqual(date("2024-02-25"));
  });
});

describe("calculateAge", function () {
  it("finds the exact age and the next birthday of a leap day birth", function () {
    const age = calculateAge(date("2000-02-29"), date("2025-02-27"));
    expect(age?.difference.years).toBe(24);
    expect(age?.difference.months).toBe(11);
    expect(age?.nextAge).toBe(25);
    expect(age?.daysUntilNextBirthday).toBe(1);
    expect(age?.nextBirthday).toBe(toDayNumber(date("2025-02-28")));
  });

  it("reports a birthday today as zero days away", function () {
    expect(calculateAge(date("1990-06-15"), date("2026-06-15"))?.daysUntilNextBirthday).toBe(0);
    expect(calculateAge(date("2030-01-01"), date("2026-06-15"))).toBeUndefined();
  });
});

describe("getWeekDetails", function () {
  it("follows ISO 8601 week numbering at year boundaries", function () {
    expect(getWeekDetails(date("2021-01-03"))).toMatchObject({ week: 53, weekYear: 2020 });
    expect(getWeekDetails(date("2024-12-30"))).toMatchObject({ week: 1, weekYear: 2025 });
    expect(getWeekDetails(date("2026-12-02"))).toMatchObject({
      week: 49,
      weekYear: 2026,
      isoWeekday: 3,
      dayOfYear: 336,
      quarter: 4,
      weeksInWeekYear: 53,
    });
  });
});
