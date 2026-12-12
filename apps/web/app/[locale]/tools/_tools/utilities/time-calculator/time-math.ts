import { hasText } from "../../../../../../lib/values";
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
  /^P(?:(\d+(?:[.,]\d+)?)W)?(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/iu;

const clockDurationPattern = /^(\d+):([0-5]?\d)(?::([0-5]?\d(?:\.\d+)?))?$/u;

export function parseDuration(text: string): number | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const sign = trimmed.startsWith("-") ? -1 : 1;
  const body = trimmed.replace(/^[+-]\s*/u, "");
  const seconds = parseIsoDuration(body) ?? parseClockDuration(body) ?? parseUnitDuration(body);
  return seconds === undefined ? undefined : roundToMilliseconds(sign * seconds);
}

function parseNumber(value: string | undefined) {
  return hasText(value) ? Number(value.replace(",", ".")) : 0;
}

function parseIsoDuration(text: string): number | undefined {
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

function parseClockDuration(text: string): number | undefined {
  const match = clockDurationPattern.exec(text);
  if (!match) return undefined;
  return parseNumber(match[1]) * 3_600 + parseNumber(match[2]) * 60 + parseNumber(match[3]);
}

function parseUnitDuration(text: string): number | undefined {
  if (/^\d+(?:[.,]\d+)?$/u.test(text)) return parseNumber(text) * 60;
  const tokenPattern = /\s*(\d+(?:[.,]\d+)?)\s*([a-z]+)\s*,?/giuy;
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

export function splitDuration(totalSeconds: number) {
  const absoluteSeconds = Math.abs(totalSeconds);
  const hours = Math.floor(absoluteSeconds / 3_600);
  const minutes = Math.floor((absoluteSeconds % 3_600) / 60);
  const seconds = roundToMilliseconds(absoluteSeconds % 60);
  return { sign: totalSeconds < 0 ? -1 : 1, hours, minutes, seconds } as const;
}

export function formatClockDuration(totalSeconds: number) {
  const { sign, hours, minutes, seconds } = splitDuration(totalSeconds);
  const wholeSeconds = Math.floor(seconds);
  const fraction = roundToMilliseconds(seconds - wholeSeconds);
  const fractionText = fraction > 0 ? String(fraction).slice(1) : "";
  return `${sign < 0 ? "-" : ""}${hours}:${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")}${fractionText}`;
}

export function formatIsoDuration(totalSeconds: number) {
  const { sign, hours, minutes, seconds } = splitDuration(totalSeconds);
  const parts = [
    hours > 0 ? `${hours}H` : "",
    minutes > 0 ? `${minutes}M` : "",
    seconds > 0 ? `${seconds}S` : "",
  ].join("");
  return `${sign < 0 ? "-" : ""}PT${parts || "0S"}`;
}

export function parseClockTime(value: string): number | undefined {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/u.exec(value.trim());
  if (!match) return undefined;
  return Number(match[1]) * 3_600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
}

export function timeBetween(startSeconds: number, endSeconds: number) {
  const overnight = endSeconds < startSeconds;
  return { seconds: endSeconds - startSeconds + (overnight ? secondsPerDay : 0), overnight };
}

export function addToClockTime(timeSeconds: number, durationSeconds: number) {
  const total = timeSeconds + durationSeconds;
  const dayOffset = Math.floor(total / secondsPerDay);
  return { timeSeconds: roundToMilliseconds(total - dayOffset * secondsPerDay), dayOffset };
}
