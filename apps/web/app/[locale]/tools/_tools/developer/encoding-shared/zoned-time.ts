/** A wall-clock time in a time zone. `month` is 1–12 and `weekday` is 0 for Sunday. */
export interface ZonedDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

interface ZonedParts extends ZonedDateTime {
  weekday: number;
}

const partFormatters = new Map<string, Intl.DateTimeFormat>();
const weekdayNumbers: Readonly<Record<string, number>> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getPartFormatter(timeZone: string) {
  let formatter = partFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      era: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      weekday: "short",
    });
    partFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The wall-clock date and time of an instant in a time zone. */
export function getZonedParts(epochMilliseconds: number, timeZone: string): ZonedParts {
  const values: Record<string, string> = {};
  for (const part of getPartFormatter(timeZone).formatToParts(epochMilliseconds)) {
    values[part.type] = part.value;
  }
  const year = Number(values["year"]);
  return {
    year: values["era"] === "BC" ? 1 - year : year,
    month: Number(values["month"]),
    day: Number(values["day"]),
    hour: Number(values["hour"]),
    minute: Number(values["minute"]),
    second: Number(values["second"]),
    weekday: weekdayNumbers[values["weekday"] ?? ""] ?? 0,
  };
}

function wallTimeAsUtc(dateTime: ZonedDateTime) {
  const date = new Date(0);
  date.setUTCFullYear(dateTime.year, dateTime.month - 1, dateTime.day);
  date.setUTCHours(dateTime.hour, dateTime.minute, dateTime.second, 0);
  return date.getTime();
}

/** Minutes the time zone is ahead of UTC at an instant, such as `60` for Paris in winter. */
export function getTimeZoneOffsetMinutes(epochMilliseconds: number, timeZone: string) {
  const wholeSeconds = Math.floor(epochMilliseconds / 1_000) * 1_000;
  return Math.round((wallTimeAsUtc(getZonedParts(wholeSeconds, timeZone)) - wholeSeconds) / 60_000);
}

/** Formats an offset in minutes as `+01:00`, or `+0100` with an empty separator. */
export function formatOffset(offsetMinutes: number, separator = ":") {
  const sign = offsetMinutes < 0 ? "-" : "+";
  const absolute = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, "0");
  const minutes = String(absolute % 60).padStart(2, "0");
  return `${sign}${hours}${separator}${minutes}`;
}

function isSameWallTime(left: ZonedDateTime, right: ZonedDateTime) {
  return (
    left.year === right.year &&
    left.month === right.month &&
    left.day === right.day &&
    left.hour === right.hour &&
    left.minute === right.minute &&
    left.second === right.second
  );
}

/**
 * The instant a wall-clock time names in a time zone. `exists` is false for times skipped by a
 * daylight saving change; the instant then falls just after the gap. Repeated times resolve
 * to their first occurrence.
 */
export function zonedTimeToEpoch(dateTime: ZonedDateTime, timeZone: string) {
  const utc = wallTimeAsUtc(dateTime);
  const earlierOffset = getTimeZoneOffsetMinutes(utc - 86_400_000, timeZone);
  const laterOffset = getTimeZoneOffsetMinutes(utc + 86_400_000, timeZone);
  const candidates = [utc - earlierOffset * 60_000, utc - laterOffset * 60_000].toSorted(
    function compareInstants(left, right) {
      return left - right;
    },
  );
  for (const candidate of candidates) {
    if (isSameWallTime(getZonedParts(candidate, timeZone), dateTime)) {
      return { epochMilliseconds: candidate, exists: true };
    }
  }
  return { epochMilliseconds: utc - earlierOffset * 60_000, exists: false };
}
