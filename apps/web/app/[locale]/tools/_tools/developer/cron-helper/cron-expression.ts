import { getZonedParts, zonedTimeToEpoch, type ZonedDateTime } from "../encoding-shared/zoned-time";

export const cronFieldNames = [
  "second",
  "minute",
  "hour",
  "day-of-month",
  "month",
  "day-of-week",
] as const;
export type CronFieldName = (typeof cronFieldNames)[number];

type CronError =
  | "field-count"
  | "invalid-value"
  | "out-of-range"
  | "invalid-step"
  | "unsupported-macro";

export interface CronSchedule {
  daysOfMonth: {
    lastDay: boolean;
    lastDayOffsets: readonly number[];
    lastWeekday: boolean;
    nearestWeekdays: readonly number[];
    unrestricted: boolean;
    values: ReadonlySet<number>;
  };
  daysOfWeek: {
    last: readonly number[];
    nth: readonly (readonly [weekday: number, occurrence: number])[];
    unrestricted: boolean;
    values: ReadonlySet<number>;
  };
  /** The six fields as written, seconds included (`0` when the expression has five). */
  fields: Readonly<Record<CronFieldName, string>>;
  hasSeconds: boolean;
  hours: ReadonlySet<number>;
  minutes: ReadonlySet<number>;
  months: ReadonlySet<number>;
  seconds: ReadonlySet<number>;
}

export type CronParseResult =
  | { ok: true; schedule: CronSchedule }
  | { ok: false; error: CronError; field?: CronFieldName; token?: string };

const macros: Readonly<Record<string, string>> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

const monthNames = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];
const weekdayNames = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

const fieldRanges: Readonly<Record<CronFieldName, readonly [number, number]>> = {
  second: [0, 59],
  minute: [0, 59],
  hour: [0, 23],
  "day-of-month": [1, 31],
  month: [1, 12],
  "day-of-week": [0, 7],
};

class CronFieldError extends Error {
  readonly code: CronError;
  readonly token: string;

  constructor(code: CronError, token: string) {
    super(code);
    this.code = code;
    this.token = token;
  }
}

function parseValue(text: string, field: CronFieldName) {
  const upper = text.toUpperCase();
  if (field === "month") {
    const index = monthNames.indexOf(upper);
    if (index >= 0) return index + 1;
  }
  if (field === "day-of-week") {
    const index = weekdayNames.indexOf(upper);
    if (index >= 0) return index;
  }
  if (!/^\d+$/.test(text)) throw new CronFieldError("invalid-value", text);
  const value = Number(text);
  const [minimum, maximum] = fieldRanges[field];
  if (value < minimum || value > maximum) throw new CronFieldError("out-of-range", text);
  return value;
}

function addRange(
  values: Set<number>,
  field: CronFieldName,
  start: number,
  end: number,
  step: number,
) {
  const [minimum, maximum] = fieldRanges[field];
  if (start <= end) {
    for (let value = start; value <= end; value += step) values.add(value);
    return;
  }
  if (field !== "day-of-week") throw new CronFieldError("out-of-range", `${start}-${end}`);
  const span = maximum - minimum;
  for (let offset = 0; offset <= end - start + span; offset += step) {
    values.add(((start - minimum + offset) % span) + minimum);
  }
}

function parseItem(item: string, field: CronFieldName, values: Set<number>) {
  const [rangeText = "", stepText, extra] = item.split("/");
  if (extra !== undefined || rangeText === "") throw new CronFieldError("invalid-value", item);
  let step = 1;
  if (stepText !== undefined) {
    if (!/^\d+$/.test(stepText) || Number(stepText) === 0) {
      throw new CronFieldError("invalid-step", item);
    }
    step = Number(stepText);
  }
  const [minimum, maximum] = fieldRanges[field];
  const fieldMaximum = field === "day-of-week" ? 6 : maximum;
  if (rangeText === "*" || rangeText === "?") {
    if (rangeText === "?" && field !== "day-of-month" && field !== "day-of-week") {
      throw new CronFieldError("invalid-value", item);
    }
    addRange(values, field, minimum, fieldMaximum, step);
    return;
  }
  const [startText = "", endText, rangeExtra] = rangeText.split("-");
  if (rangeExtra !== undefined) throw new CronFieldError("invalid-value", item);
  const start = parseValue(startText, field);
  const end =
    endText === undefined
      ? stepText === undefined
        ? start
        : fieldMaximum
      : parseValue(endText, field);
  addRange(values, field, start, end, step);
}

interface ParsedDayOfMonth {
  lastDay: boolean;
  lastDayOffsets: number[];
  lastWeekday: boolean;
  nearestWeekdays: number[];
  values: Set<number>;
}

function parseDayOfMonth(text: string): ParsedDayOfMonth {
  const parsed: ParsedDayOfMonth = {
    lastDay: false,
    lastDayOffsets: [],
    lastWeekday: false,
    nearestWeekdays: [],
    values: new Set(),
  };
  for (const item of text.split(",")) {
    const upper = item.toUpperCase();
    if (upper === "L") parsed.lastDay = true;
    else if (upper === "LW") parsed.lastWeekday = true;
    else if (/^L-\d+$/.test(upper)) {
      const offset = Number(upper.slice(2));
      if (offset > 30) throw new CronFieldError("out-of-range", item);
      parsed.lastDayOffsets.push(offset);
    } else if (/^\d+W$/.test(upper)) {
      parsed.nearestWeekdays.push(parseValue(upper.slice(0, -1), "day-of-month"));
    } else {
      parseItem(item, "day-of-month", parsed.values);
    }
  }
  return parsed;
}

interface ParsedDayOfWeek {
  last: number[];
  nth: [number, number][];
  values: Set<number>;
}

function parseDayOfWeek(text: string): ParsedDayOfWeek {
  const parsed: ParsedDayOfWeek = { last: [], nth: [], values: new Set() };
  for (const item of text.split(",")) {
    const upper = item.toUpperCase();
    const lastMatch = /^(\w+)L$/.exec(upper);
    const nthMatch = /^(\w+)#(\d)$/.exec(upper);
    if (upper === "L") {
      parsed.values.add(6);
    } else if (lastMatch?.[1] !== undefined && !weekdayNames.includes(upper)) {
      parsed.last.push(parseValue(lastMatch[1], "day-of-week") % 7);
    } else if (nthMatch?.[1] !== undefined) {
      const occurrence = Number(nthMatch[2]);
      if (occurrence < 1 || occurrence > 5) throw new CronFieldError("out-of-range", item);
      parsed.nth.push([parseValue(nthMatch[1], "day-of-week") % 7, occurrence]);
    } else {
      const values = new Set<number>();
      parseItem(item, "day-of-week", values);
      for (const value of values) parsed.values.add(value % 7);
    }
  }
  return parsed;
}

function parseSimpleField(text: string, field: CronFieldName) {
  const values = new Set<number>();
  for (const item of text.split(",")) parseItem(item, field, values);
  return values;
}

/** Expands `@daily` and its siblings to the five fields they stand for. */
export function expandCronMacro(expression: string) {
  return macros[expression.trim().toLowerCase()] ?? expression.trim();
}

/**
 * Parses a cron expression with five fields (minute to day of week) or six (seconds first),
 * the `@hourly`-style macros, names such as `MON` and `JAN`, lists, ranges, steps, and the
 * `L`, `W`, and `#` day extensions.
 */
export function parseCron(expression: string): CronParseResult {
  const trimmed = expression.trim();
  if (trimmed.toLowerCase() === "@reboot") return { ok: false, error: "unsupported-macro" };
  const parts = expandCronMacro(trimmed).split(/\s+/).filter(Boolean);
  if (parts.length !== 5 && parts.length !== 6) return { ok: false, error: "field-count" };
  const hasSeconds = parts.length === 6;
  const [second, minute, hour, dayOfMonth, month, dayOfWeek] = hasSeconds ? parts : ["0", ...parts];
  const fields: Record<CronFieldName, string> = {
    second: second ?? "0",
    minute: minute ?? "*",
    hour: hour ?? "*",
    "day-of-month": dayOfMonth ?? "*",
    month: month ?? "*",
    "day-of-week": dayOfWeek ?? "*",
  };

  let currentField: CronFieldName = "second";
  try {
    const seconds = parseSimpleField(fields.second, currentField);
    currentField = "minute";
    const minutes = parseSimpleField(fields.minute, currentField);
    currentField = "hour";
    const hours = parseSimpleField(fields.hour, currentField);
    currentField = "day-of-month";
    const daysOfMonth = parseDayOfMonth(fields["day-of-month"]);
    currentField = "month";
    const months = parseSimpleField(fields.month, currentField);
    currentField = "day-of-week";
    const daysOfWeek = parseDayOfWeek(fields["day-of-week"]);
    return {
      ok: true,
      schedule: {
        daysOfMonth: { ...daysOfMonth, unrestricted: /^[*?]/.test(fields["day-of-month"]) },
        daysOfWeek: { ...daysOfWeek, unrestricted: /^[*?]/.test(fields["day-of-week"]) },
        fields,
        hasSeconds,
        hours,
        minutes,
        months,
        seconds,
      },
    };
  } catch (error) {
    if (error instanceof CronFieldError) {
      return { ok: false, error: error.code, field: currentField, token: error.token };
    }
    throw error;
  }
}

function daysInMonth(year: number, month: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, 0);
  return date.getUTCDate();
}

function weekdayOf(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCDay();
}

function nearestWeekday(year: number, month: number, target: number, lastDay: number) {
  if (target > lastDay) return null;
  const weekday = weekdayOf(year, month, target);
  if (weekday === 6) return target === 1 ? 3 : target - 1;
  if (weekday === 0) return target === lastDay ? target - 2 : target + 1;
  return target;
}

function matchesDay(schedule: CronSchedule, year: number, month: number, day: number) {
  const lastDay = daysInMonth(year, month);
  const weekday = weekdayOf(year, month, day);
  const { daysOfMonth, daysOfWeek } = schedule;

  const matchesDayOfMonth =
    daysOfMonth.values.has(day) ||
    (daysOfMonth.lastDay && day === lastDay) ||
    daysOfMonth.lastDayOffsets.includes(lastDay - day) ||
    (daysOfMonth.lastWeekday && day === nearestWeekday(year, month, lastDay, lastDay)) ||
    daysOfMonth.nearestWeekdays.some(function matchesNearest(target) {
      return nearestWeekday(year, month, target, lastDay) === day;
    });
  const matchesDayOfWeek =
    daysOfWeek.values.has(weekday) ||
    (daysOfWeek.last.includes(weekday) && day + 7 > lastDay) ||
    daysOfWeek.nth.some(function matchesOccurrence([nthWeekday, occurrence]) {
      return nthWeekday === weekday && Math.ceil(day / 7) === occurrence;
    });

  if (daysOfMonth.unrestricted && daysOfWeek.unrestricted) return true;
  if (daysOfMonth.unrestricted) return matchesDayOfWeek;
  if (daysOfWeek.unrestricted) return matchesDayOfMonth;
  return matchesDayOfMonth || matchesDayOfWeek;
}

function normalize(dateTime: ZonedDateTime): ZonedDateTime {
  const date = new Date(0);
  date.setUTCFullYear(dateTime.year, dateTime.month - 1, dateTime.day);
  date.setUTCHours(dateTime.hour, dateTime.minute, dateTime.second, 0);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
  };
}

const maximumSteps = 500_000;
const searchYears = 30;

/**
 * The next times a schedule fires after an instant, judged by the wall clock of a time zone.
 * Wall-clock times skipped by a daylight saving change do not fire, and repeated ones fire
 * once, like cron on a machine set to that zone.
 */
export function getNextCronRuns(
  schedule: CronSchedule,
  after: number,
  timeZone: string,
  count: number,
) {
  const runs: number[] = [];
  const start = Math.floor(after / 1_000) * 1_000 + 1_000;
  let wall: ZonedDateTime = getZonedParts(start, timeZone);
  if (!schedule.hasSeconds && wall.second > 0) {
    wall = normalize({ ...wall, minute: wall.minute + 1, second: 0 });
  }
  const lastYear = wall.year + searchYears;

  for (let step = 0; step < maximumSteps && runs.length < count; step += 1) {
    if (wall.year > lastYear) break;
    if (!schedule.months.has(wall.month)) {
      wall = normalize({ ...wall, month: wall.month + 1, day: 1, hour: 0, minute: 0, second: 0 });
    } else if (!matchesDay(schedule, wall.year, wall.month, wall.day)) {
      wall = normalize({ ...wall, day: wall.day + 1, hour: 0, minute: 0, second: 0 });
    } else if (!schedule.hours.has(wall.hour)) {
      wall = normalize({ ...wall, hour: wall.hour + 1, minute: 0, second: 0 });
    } else if (!schedule.minutes.has(wall.minute)) {
      wall = normalize({ ...wall, minute: wall.minute + 1, second: 0 });
    } else if (!schedule.seconds.has(wall.second)) {
      wall = normalize({ ...wall, second: wall.second + 1 });
    } else {
      const { epochMilliseconds, exists } = zonedTimeToEpoch(wall, timeZone);
      if (exists && epochMilliseconds >= start && epochMilliseconds > (runs.at(-1) ?? -Infinity)) {
        runs.push(epochMilliseconds);
      }
      wall = normalize(
        schedule.hasSeconds
          ? { ...wall, second: wall.second + 1 }
          : { ...wall, minute: wall.minute + 1, second: 0 },
      );
    }
  }
  return runs;
}
