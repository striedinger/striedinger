import { getNumberFormat } from "../../../../../../lib/intl-cache";

export type DurationUnit =
  | "year"
  | "month"
  | "week"
  | "day"
  | "hour"
  | "minute"
  | "second"
  | "millisecond";

const listFormats = new Map<string, Intl.ListFormat>();

/** Formats a count with its localized unit, such as “3 days” or “3 Tage”. */
export function formatUnit(
  locale: string,
  value: number,
  unit: DurationUnit,
  maximumFractionDigits = 0,
) {
  return getNumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits,
  }).format(value);
}

/** Formats several unit counts as one localized list, skipping zeros unless all are zero. */
export function formatUnitList(
  locale: string,
  parts: readonly (readonly [value: number, unit: DurationUnit])[],
) {
  const nonZeroParts = parts.filter(function isNonZero([value]) {
    return value !== 0;
  });
  const shownParts = nonZeroParts.length > 0 ? nonZeroParts : parts.slice(-1);
  let listFormat = listFormats.get(locale);
  if (!listFormat) {
    listFormat = new Intl.ListFormat(locale, { type: "unit", style: "long" });
    listFormats.set(locale, listFormat);
  }
  return listFormat.format(
    shownParts.map(function formatPart([value, unit]) {
      return formatUnit(locale, value, unit);
    }),
  );
}

/** Formats a plain number with grouping for the locale. */
export function formatNumber(locale: string, value: number, maximumFractionDigits = 0) {
  return getNumberFormat(locale, { maximumFractionDigits }).format(value);
}
