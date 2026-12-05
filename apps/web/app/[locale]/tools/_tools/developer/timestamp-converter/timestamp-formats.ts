import {
  formatOffset,
  getTimeZoneOffsetMinutes,
  getZonedParts,
  zonedTimeToEpoch,
} from "../encoding-shared/zoned-time";

export const timestampUnits = [
  "auto",
  "seconds",
  "milliseconds",
  "microseconds",
  "nanoseconds",
] as const;
export type TimestampUnit = (typeof timestampUnits)[number];

export type DetectedFormat = Exclude<TimestampUnit, "auto"> | "iso-8601" | "rfc-2822" | "date-text";

export interface ParsedTimestamp {
  detected: DetectedFormat;
  epochMilliseconds: number;
}

const unitMilliseconds = {
  seconds: 1_000,
  milliseconds: 1,
  microseconds: 0.001,
  nanoseconds: 0.000_001,
} as const;

const maximumEpochMilliseconds = 8.64e15;

function detectUnit(integerDigits: number): Exclude<TimestampUnit, "auto"> {
  if (integerDigits <= 11) return "seconds";
  if (integerDigits <= 14) return "milliseconds";
  if (integerDigits <= 17) return "microseconds";
  return "nanoseconds";
}

const isoPattern =
  /^([+-]\d{6}|\d{4})-(\d{2})(?:-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;

function parseIso(text: string, timeZone: string): number | null {
  const match = isoPattern.exec(text);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction, offset] = match;
  const dateTime = {
    year: Number(year),
    month: Number(month),
    day: Number(day ?? 1),
    hour: Number(hour ?? 0),
    minute: Number(minute ?? 0),
    second: Number(second ?? 0),
  };
  if (dateTime.month < 1 || dateTime.month > 12 || dateTime.day < 1 || dateTime.day > 31) {
    return null;
  }
  if (dateTime.hour > 24 || dateTime.minute > 59 || dateTime.second > 60) return null;
  const milliseconds = fraction === undefined ? 0 : Number(`0.${fraction}`) * 1_000;
  if (offset === undefined) {
    return zonedTimeToEpoch(dateTime, timeZone).epochMilliseconds + milliseconds;
  }
  const utc = Date.UTC(
    dateTime.year,
    dateTime.month - 1,
    dateTime.day,
    dateTime.hour,
    dateTime.minute,
    dateTime.second,
  );
  if (offset.toUpperCase() === "Z") return utc + milliseconds;
  const sign = offset.startsWith("-") ? -1 : 1;
  const digits = offset.slice(1).replace(":", "");
  const offsetMinutes = Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2) || "0");
  return utc - sign * offsetMinutes * 60_000 + milliseconds;
}

const rfc2822Pattern =
  /^(?:[a-z]{3},\s*)?\d{1,2}\s+[a-z]{3}\s+\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[+-]\d{4}|ut|utc|gmt|z|[ecmp][sd]t)?$/i;

/**
 * Reads a Unix timestamp in seconds, milliseconds, microseconds, or nanoseconds (guessed from
 * its digit count unless a unit is given), an ISO 8601 or RFC 2822 date, or other date text.
 * Dates without an offset are read as wall-clock time in the time zone.
 */
export function parseTimestamp(
  input: string,
  unit: TimestampUnit,
  timeZone: string,
): ParsedTimestamp | null {
  const text = input.trim();
  if (!text) return null;
  const numberMatch = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (numberMatch) {
    const resolvedUnit = unit === "auto" ? detectUnit(numberMatch[2]?.length ?? 0) : unit;
    const epochMilliseconds = Number(text) * unitMilliseconds[resolvedUnit];
    return Math.abs(epochMilliseconds) <= maximumEpochMilliseconds
      ? { detected: resolvedUnit, epochMilliseconds }
      : null;
  }
  const iso = parseIso(text, timeZone);
  if (iso !== null && Math.abs(iso) <= maximumEpochMilliseconds) {
    return { detected: "iso-8601", epochMilliseconds: iso };
  }
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) return null;
  return {
    detected: rfc2822Pattern.test(text) ? "rfc-2822" : "date-text",
    epochMilliseconds: parsed,
  };
}

function pad(value: number, width = 2) {
  const sign = value < 0 ? "-" : "";
  return sign + String(Math.abs(value)).padStart(width, "0");
}

const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function getDayOfYear(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  const start = new Date(0);
  start.setUTCFullYear(year, 0, 1);
  return Math.round((date.getTime() - start.getTime()) / 86_400_000) + 1;
}

/** The ISO 8601 week date, such as `2026-W49-3`, where weeks start on Monday. */
export function getIsoWeekDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  const isoWeekday = date.getUTCDay() === 0 ? 7 : date.getUTCDay();
  date.setUTCDate(date.getUTCDate() + 4 - isoWeekday);
  const weekYear = date.getUTCFullYear();
  const week = Math.ceil(getDayOfYear(weekYear, date.getUTCMonth() + 1, date.getUTCDate()) / 7);
  return `${pad(weekYear, 4)}-W${pad(week)}-${isoWeekday}`;
}

export interface TimestampFormats {
  dayOfYear: number;
  excelSerial: string;
  httpDate: string;
  iso: string;
  isoUtc: string;
  isoWeek: string;
  rfc2822: string;
  rfc3339: string;
  sql: string;
  unixMicroseconds: string;
  unixMilliseconds: string;
  unixNanoseconds: string;
  unixSeconds: string;
}

/** Writes an instant in the machine-readable formats, in a time zone where they have one. */
export function formatTimestamp(epochMilliseconds: number, timeZone: string): TimestampFormats {
  const date = new Date(epochMilliseconds);
  const parts = getZonedParts(epochMilliseconds, timeZone);
  const offsetMinutes = getTimeZoneOffsetMinutes(epochMilliseconds, timeZone);
  const offset = formatOffset(offsetMinutes);
  const wholeMilliseconds = Math.floor(epochMilliseconds);
  const millisecond = ((wholeMilliseconds % 1_000) + 1_000) % 1_000;
  const datePart = `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}`;
  const timePart = `${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
  const fraction = millisecond ? `.${pad(millisecond, 3)}` : "";
  const microseconds = Math.round(epochMilliseconds * 1_000);

  return {
    dayOfYear: getDayOfYear(parts.year, parts.month, parts.day),
    excelSerial: String(
      Number(((epochMilliseconds + offsetMinutes * 60_000) / 86_400_000 + 25_569).toFixed(6)),
    ),
    httpDate: date.toUTCString(),
    iso: `${datePart}T${timePart}.${pad(millisecond, 3)}${offset}`,
    isoUtc: date.toISOString(),
    isoWeek: getIsoWeekDate(parts.year, parts.month, parts.day),
    rfc2822: `${weekdayNames[parts.weekday] ?? ""}, ${pad(parts.day)} ${monthNames[parts.month - 1] ?? ""} ${pad(parts.year, 4)} ${timePart} ${formatOffset(offsetMinutes, "")}`,
    rfc3339: `${datePart}T${timePart}${fraction}${offsetMinutes === 0 ? "Z" : offset}`,
    sql: `${datePart} ${timePart}${fraction}`,
    unixMicroseconds: String(microseconds),
    unixMilliseconds: String(Math.floor(epochMilliseconds)),
    unixNanoseconds: `${microseconds}000`,
    unixSeconds: String(Math.floor(epochMilliseconds / 1_000)),
  };
}

const relativeUnits: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000_000],
  ["month", 2_592_000_000],
  ["week", 604_800_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
  ["second", 1_000],
];

/** The largest whole unit between two instants, for `Intl.RelativeTimeFormat`. */
export function getRelativeTime(epochMilliseconds: number, now: number) {
  const difference = epochMilliseconds - now;
  for (const [unit, size] of relativeUnits) {
    if (Math.abs(difference) >= size || unit === "second") {
      return { unit, value: Math.round(difference / size) };
    }
  }
  return { unit: "second" as const, value: 0 };
}

/** The wall-clock time of an instant as a `datetime-local` input value. */
export function toDateTimeLocalValue(epochMilliseconds: number, timeZone: string) {
  const parts = getZonedParts(epochMilliseconds, timeZone);
  if (parts.year < 1 || parts.year > 9_999) return "";
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
}
