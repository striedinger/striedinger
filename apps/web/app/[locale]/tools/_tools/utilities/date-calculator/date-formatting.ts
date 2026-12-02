import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { dayNumberToDate } from "./date-math";

/** A day formatted in full for the locale, such as “Wednesday, December 2, 2026”. */
export function formatFullDate(locale: string, dayNumber: number) {
  return getDateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(
    dayNumberToDate(dayNumber),
  );
}

/** The localized weekday name, from 0 (Sunday) to 6 (Saturday). */
export function formatWeekday(locale: string, weekday: number, width: "long" | "short") {
  return getDateTimeFormat(locale, { weekday: width, timeZone: "UTC" }).format(
    dayNumberToDate(3 + weekday),
  );
}

/** A localized range of two days, such as “Nov 30 – Dec 6, 2026”. */
export function formatDayRange(locale: string, startDayNumber: number, endDayNumber: number) {
  return getDateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).formatRange(
    dayNumberToDate(startDayNumber),
    dayNumberToDate(endDayNumber),
  );
}
