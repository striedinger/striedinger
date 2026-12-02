const secondsPerDay = 86_400;

const unitSeconds: Readonly<Record<string, number>> = {
  w: 604_800,
  d: 86_400,
  h: 3_600,
  m: 60,
  s: 1,
  ms: 0.001,
};

const unitAliases: Readonly<Record<string, string>> = {
  w: "w",
  wk: "w",
  wks: "w",
  week: "w",
  weeks: "w",
  d: "d",
  day: "d",
  days: "d",
  h: "h",
  hr: "h",
  hrs: "h",
  hour: "h",
  hours: "h",
  m: "m",
  min: "m",
  mins: "m",
  minute: "m",
  minutes: "m",
  s: "s",
  sec: "s",
  secs: "s",
  second: "s",
  seconds: "s",
  ms: "ms",
};

const isoDurationPattern =
  /^P(?:(\d+(?:[.,]\d+)?)W)?(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/i;

const clockDurationPattern = /^(\d+):([0-5]?\d)(?::([0-5]?\d(?:\.\d+)?))?$/;

/**
 * Reads a duration in seconds from `1h 30m`, `1.5h`, `2:20:00`, `2:20` (hours and minutes),
 * `PT1H30M`, or a bare number of minutes. A leading `-` makes it negative.
 */
export function parseDuration(text: string): number | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const sign = trimmed.startsWith("-") ? -1 : 1;
  const body = trimmed.replace(/^[+-]\s*/, "");
  const seconds = parseIsoDuration(body) ?? parseClockDuration(body) ?? parseUnitDuration(body);
  return seconds === undefined ? undefined : roundToMilliseconds(sign * seconds);
}

function parseNumber(value: string | undefined) {
  return value ? Number(value.replace(",", ".")) : 0;
}

function parseIsoDuration(text: string) {
  const match = isoDurationPattern.exec(text);
  if (!match || text.toUpperCase() === "P" || text.toUpperCase().endsWith("T")) return undefined;
  return (
    parseNumber(match[1]) * 604_800 +
    parseNumber(match[2]) * 86_400 +
    parseNumber(match[3]) * 3_600 +
    parseNumber(match[4]) * 60 +
    parseNumber(match[5])
  );
}

function parseClockDuration(text: string) {
  const match = clockDurationPattern.exec(text);
  if (!match) return undefined;
  return parseNumber(match[1]) * 3_600 + parseNumber(match[2]) * 60 + parseNumber(match[3]);
}

function parseUnitDuration(text: string) {
  if (/^\d+(?:[.,]\d+)?$/.test(text)) return parseNumber(text) * 60;
  const tokenPattern = /\s*(\d+(?:[.,]\d+)?)\s*([a-z]+)\s*,?/giy;
  let total = 0;
  let consumed = 0;
  let match = tokenPattern.exec(text);
  while (match) {
    const unit = unitAliases[(match[2] ?? "").toLowerCase()];
    const multiplier = unit === undefined ? undefined : unitSeconds[unit];
    if (multiplier === undefined) return undefined;
    total += parseNumber(match[1]) * multiplier;
    consumed = tokenPattern.lastIndex;
    match = tokenPattern.exec(text);
  }
  return consumed === text.length && consumed > 0 ? total : undefined;
}

function roundToMilliseconds(seconds: number) {
  return Math.round(seconds * 1_000) / 1_000;
}

/** Splits seconds into whole hours, minutes, and seconds, keeping the sign apart. */
export function splitDuration(totalSeconds: number) {
  const absoluteSeconds = Math.abs(totalSeconds);
  const hours = Math.floor(absoluteSeconds / 3_600);
  const minutes = Math.floor((absoluteSeconds % 3_600) / 60);
  const seconds = roundToMilliseconds(absoluteSeconds % 60);
  return { sign: totalSeconds < 0 ? -1 : 1, hours, minutes, seconds } as const;
}

/** Formats seconds as `h:mm:ss`, such as `-1:05:09` or `26:00:00.5`. */
export function formatClockDuration(totalSeconds: number) {
  const { sign, hours, minutes, seconds } = splitDuration(totalSeconds);
  const wholeSeconds = Math.floor(seconds);
  const fraction = roundToMilliseconds(seconds - wholeSeconds);
  const fractionText = fraction > 0 ? String(fraction).slice(1) : "";
  return `${sign < 0 ? "-" : ""}${hours}:${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")}${fractionText}`;
}

/** Formats seconds as an ISO 8601 duration in hours, minutes, and seconds, such as `PT1H30M`. */
export function formatIsoDuration(totalSeconds: number) {
  const { sign, hours, minutes, seconds } = splitDuration(totalSeconds);
  const parts = [
    hours > 0 ? `${hours}H` : "",
    minutes > 0 ? `${minutes}M` : "",
    seconds > 0 ? `${seconds}S` : "",
  ].join("");
  return `${sign < 0 ? "-" : ""}PT${parts || "0S"}`;
}

/** Reads a clock time such as `09:30` or `23:15:10` as seconds after midnight. */
export function parseClockTime(value: string): number | undefined {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(value.trim());
  if (!match) return undefined;
  return Number(match[1]) * 3_600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
}

/** The time from one clock time to the next, wrapping past midnight when the end is earlier. */
export function timeBetween(startSeconds: number, endSeconds: number) {
  const overnight = endSeconds < startSeconds;
  return { seconds: endSeconds - startSeconds + (overnight ? secondsPerDay : 0), overnight };
}

/** Adds a duration to a clock time and reports how many days it moved forward or back. */
export function addToClockTime(timeSeconds: number, durationSeconds: number) {
  const total = timeSeconds + durationSeconds;
  const dayOffset = Math.floor(total / secondsPerDay);
  return { timeSeconds: roundToMilliseconds(total - dayOffset * secondsPerDay), dayOffset };
}
