export interface CalendarDate {
  day: number;
  month: number;
  year: number;
}

const millisecondsPerDay = 86_400_000;
const maximumBusinessDaySteps = 1_000_000;

/** Parses `YYYY-MM-DD` into a calendar date, rejecting impossible days. */
export function parseIsoDate(value: string): CalendarDate | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return undefined;
  }
  return { year, month, day };
}

export function formatIsoDate({ year, month, day }: CalendarDate) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Days since 1970-01-01, so date math never meets daylight saving changes. */
export function toDayNumber({ year, month, day }: CalendarDate) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return Math.round(date.getTime() / millisecondsPerDay);
}

function fromDayNumber(dayNumber: number): CalendarDate {
  const date = new Date(dayNumber * millisecondsPerDay);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** A `Date` at UTC midnight of the day, for `Intl` formatting with `timeZone: "UTC"`. */
export function dayNumberToDate(dayNumber: number) {
  return new Date(dayNumber * millisecondsPerDay);
}

/** The weekday from 0 (Sunday) to 6 (Saturday). */
export function getWeekday(dayNumber: number) {
  return (((dayNumber + 4) % 7) + 7) % 7;
}

function daysInMonth(year: number, month: number) {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 30;
}

function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Adds calendar months, keeping the day within the target month (Jan 31 + 1 month = Feb 28/29). */
function addMonths(date: CalendarDate, months: number): CalendarDate {
  const monthIndex = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex - year * 12 + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

export interface CalendarDifference {
  days: number;
  months: number;
  /** -1 when the end comes before the start. */
  sign: 1 | -1;
  totalDays: number;
  years: number;
}

/** The years, months, and days from one date to another, and the total number of days. */
export function differenceBetween(
  start: CalendarDate,
  end: CalendarDate,
  includeEndDate: boolean,
): CalendarDifference {
  const sign = toDayNumber(end) < toDayNumber(start) ? -1 : 1;
  const earlier = sign === 1 ? start : end;
  const laterDayNumber = toDayNumber(sign === 1 ? end : start) + (includeEndDate ? 1 : 0);
  const later = fromDayNumber(laterDayNumber);
  let totalMonths = (later.year - earlier.year) * 12 + (later.month - earlier.month);
  let anchor = addMonths(earlier, totalMonths);
  if (toDayNumber(anchor) > laterDayNumber) {
    totalMonths -= 1;
    anchor = addMonths(earlier, totalMonths);
  }
  return {
    sign,
    years: Math.floor(totalMonths / 12),
    months: totalMonths % 12,
    days: laterDayNumber - toDayNumber(anchor),
    totalDays: laterDayNumber - toDayNumber(earlier),
  };
}

export interface WorkweekOptions {
  /** Day numbers of holidays, as returned by `toDayNumber`. */
  holidays: ReadonlySet<number>;
  /** Weekdays that are not worked, from 0 (Sunday) to 6 (Saturday). */
  weekendDays: ReadonlySet<number>;
}

function isBusinessDay(dayNumber: number, options: WorkweekOptions) {
  return !options.weekendDays.has(getWeekday(dayNumber)) && !options.holidays.has(dayNumber);
}

export interface BusinessDayCount {
  businessDays: number;
  calendarDays: number;
  holidays: number;
  weekendDays: number;
}

/** Counts working days from the start date up to the end date (inclusive when asked). */
export function countBusinessDays(
  start: CalendarDate,
  end: CalendarDate,
  includeEndDate: boolean,
  options: WorkweekOptions,
): BusinessDayCount {
  const startDayNumber = Math.min(toDayNumber(start), toDayNumber(end));
  const endDayNumber = Math.max(toDayNumber(start), toDayNumber(end)) + (includeEndDate ? 1 : 0);
  const count = { businessDays: 0, calendarDays: endDayNumber - startDayNumber, holidays: 0 };
  let weekendDays = 0;
  for (let dayNumber = startDayNumber; dayNumber < endDayNumber; dayNumber += 1) {
    if (options.weekendDays.has(getWeekday(dayNumber))) weekendDays += 1;
    else if (options.holidays.has(dayNumber)) count.holidays += 1;
    else count.businessDays += 1;
  }
  return { ...count, weekendDays };
}

export type DateUnit = "days" | "weeks" | "months" | "years" | "businessDays";

/** Adds or subtracts an amount of a unit; business days skip weekends and holidays. */
export function addToDate(
  date: CalendarDate,
  amount: number,
  unit: DateUnit,
  options: WorkweekOptions,
): CalendarDate | undefined {
  switch (unit) {
    case "days":
      return fromDayNumber(toDayNumber(date) + amount);
    case "weeks":
      return fromDayNumber(toDayNumber(date) + amount * 7);
    case "months":
      return addMonths(date, amount);
    case "years":
      return addMonths(date, amount * 12);
    case "businessDays":
      return addBusinessDays(date, amount, options);
  }
}

function addBusinessDays(date: CalendarDate, amount: number, options: WorkweekOptions) {
  if (options.weekendDays.size >= 7) return undefined;
  const step = amount < 0 ? -1 : 1;
  let dayNumber = toDayNumber(date);
  let remaining = Math.abs(amount);
  let steps = 0;
  while (remaining > 0) {
    dayNumber += step;
    steps += 1;
    if (steps > maximumBusinessDaySteps) return undefined;
    if (isBusinessDay(dayNumber, options)) remaining -= 1;
  }
  return fromDayNumber(dayNumber);
}

export interface AgeDetails {
  daysUntilNextBirthday: number;
  difference: CalendarDifference;
  nextAge: number;
  nextBirthday: number;
  totalMonths: number;
}

/** A person's exact age on a day, and when their next birthday falls. */
export function calculateAge(birth: CalendarDate, onDate: CalendarDate): AgeDetails | undefined {
  const onDayNumber = toDayNumber(onDate);
  if (toDayNumber(birth) > onDayNumber) return undefined;
  const difference = differenceBetween(birth, onDate, false);
  let nextAge = onDate.year - birth.year;
  let nextBirthday = toDayNumber(addMonths(birth, nextAge * 12));
  if (nextBirthday < onDayNumber) {
    nextAge += 1;
    nextBirthday = toDayNumber(addMonths(birth, nextAge * 12));
  }
  return {
    difference,
    totalMonths: difference.years * 12 + difference.months,
    nextAge,
    nextBirthday,
    daysUntilNextBirthday: nextBirthday - onDayNumber,
  };
}

export interface WeekDetails {
  dayOfYear: number;
  daysInYear: number;
  /** The ISO weekday from 1 (Monday) to 7 (Sunday). */
  isoWeekday: number;
  quarter: number;
  week: number;
  weekEnd: number;
  weeksInWeekYear: number;
  weekStart: number;
  weekYear: number;
}

/** The ISO 8601 week, the ISO week-numbering year, the day of the year, and the quarter. */
export function getWeekDetails(date: CalendarDate): WeekDetails {
  const dayNumber = toDayNumber(date);
  const { week, weekYear, isoWeekday } = getIsoWeek(dayNumber);
  const yearStart = toDayNumber({ year: date.year, month: 1, day: 1 });
  return {
    week,
    weekYear,
    isoWeekday,
    weeksInWeekYear: getIsoWeek(toDayNumber({ year: weekYear, month: 12, day: 28 })).week,
    weekStart: dayNumber - (isoWeekday - 1),
    weekEnd: dayNumber + (7 - isoWeekday),
    dayOfYear: dayNumber - yearStart + 1,
    daysInYear: isLeapYear(date.year) ? 366 : 365,
    quarter: Math.floor((date.month - 1) / 3) + 1,
  };
}

function getIsoWeek(dayNumber: number) {
  const isoWeekday = ((getWeekday(dayNumber) + 6) % 7) + 1;
  const thursday = dayNumber + (4 - isoWeekday);
  const weekYear = fromDayNumber(thursday).year;
  const weekYearStart = toDayNumber({ year: weekYear, month: 1, day: 1 });
  return { isoWeekday, weekYear, week: Math.floor((thursday - weekYearStart) / 7) + 1 };
}

/** Reads dates written as `YYYY-MM-DD`, one per line or separated by commas. */
export function parseDateList(text: string) {
  const dayNumbers = new Set<number>();
  const invalid: string[] = [];
  for (const entry of text.split(/[\n,;]+/)) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const date = parseIsoDate(trimmed);
    if (date) dayNumbers.add(toDayNumber(date));
    else invalid.push(trimmed);
  }
  return { dayNumbers, invalid };
}
