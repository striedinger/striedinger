import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { dayNumberToDate } from "./date-math";

export function formatFullDate(locale: string, dayNumber: number) {
  return getDateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(
    dayNumberToDate(dayNumber),
  );
}

export function formatWeekday(locale: string, weekday: number, width: "long" | "short") {
  return getDateTimeFormat(locale, { weekday: width, timeZone: "UTC" }).format(
    dayNumberToDate(3 + weekday),
  );
}

export function formatDayRange(locale: string, startDayNumber: number, endDayNumber: number) {
  return getDateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).formatRange(
    dayNumberToDate(startDayNumber),
    dayNumberToDate(endDayNumber),
  );
}
