import { getDateTimeFormat } from "../../../../../../lib/intl-cache";

export interface ZonedParts {
  day: number;
  hour: number;
  minute: number;
  month: number;
  second: number;
  year: number;
}

/** The wall-clock date and time in a time zone at an instant. */
export function getZonedParts(timeZone: string, epochMilliseconds: number): ZonedParts {
  const parts = getDateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(epochMilliseconds);
  const values: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return {
    year: values["year"] ?? 1970,
    month: values["month"] ?? 1,
    day: values["day"] ?? 1,
    hour: (values["hour"] ?? 0) % 24,
    minute: values["minute"] ?? 0,
    second: values["second"] ?? 0,
  };
}

/** The zone's offset from UTC in minutes at an instant, such as `330` for India. */
export function getZoneOffsetMinutes(timeZone: string, epochMilliseconds: number) {
  const parts = getZonedParts(timeZone, epochMilliseconds);
  const wallClock = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const wholeSeconds = Math.floor(epochMilliseconds / 1_000) * 1_000;
  return Math.round((wallClock - wholeSeconds) / 60_000);
}

/** The instant a wall-clock `YYYY-MM-DDTHH:MM` time happens in a zone. */
export function zonedDateTimeToEpoch(localDateTime: string, timeZone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(localDateTime);
  if (!match) return undefined;
  const wallClock = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? 0),
  );
  if (Number.isNaN(wallClock)) return undefined;
  let guess = wallClock - getZoneOffsetMinutes(timeZone, wallClock) * 60_000;
  guess = wallClock - getZoneOffsetMinutes(timeZone, guess) * 60_000;
  return guess;
}

/** Formats an instant as a `YYYY-MM-DDTHH:MM` value for a `datetime-local` field in a zone. */
export function toLocalDateTimeValue(timeZone: string, epochMilliseconds: number) {
  const { year, month, day, hour, minute } = getZonedParts(timeZone, epochMilliseconds);
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

/** Formats an offset in minutes as `UTC+5:30`, `UTC−3`, or `UTC`. */
export function formatUtcOffset(offsetMinutes: number) {
  if (offsetMinutes === 0) return "UTC";
  const sign = offsetMinutes > 0 ? "+" : "−";
  const hours = Math.floor(Math.abs(offsetMinutes) / 60);
  const minutes = Math.abs(offsetMinutes) % 60;
  return `UTC${sign}${hours}${minutes ? `:${pad(minutes)}` : ""}`;
}

/** Every IANA zone the browser knows, or a short fallback where the list is unavailable. */
export function listTimeZones(): readonly string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}
