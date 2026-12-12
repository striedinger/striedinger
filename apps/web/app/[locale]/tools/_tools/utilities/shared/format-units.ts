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

export function formatNumber(locale: string, value: number, maximumFractionDigits = 0) {
  return getNumberFormat(locale, { maximumFractionDigits }).format(value);
}
