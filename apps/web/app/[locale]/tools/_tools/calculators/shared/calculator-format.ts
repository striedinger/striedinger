import { getNumberFormat } from "../../../../../../lib/intl-cache";

export const currencyCodes = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CNY",
  "BRL",
  "INR",
  "CAD",
  "AUD",
  "NZD",
  "CHF",
  "MXN",
  "ARS",
  "CLP",
  "COP",
  "PEN",
  "KRW",
  "HKD",
  "SGD",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "TRY",
  "ZAR",
  "AED",
] as const;

const localeCurrencies: Readonly<Record<string, string>> = {
  en: "USD",
  es: "EUR",
  de: "EUR",
  it: "EUR",
  fr: "EUR",
  pt: "BRL",
  zh: "CNY",
  ja: "JPY",
};

export function getDefaultCurrency(locale: string) {
  return localeCurrencies[locale] ?? "USD";
}

const missingValue = "—";

export function formatCurrency(locale: string, currency: string, value: number) {
  if (!Number.isFinite(value)) return missingValue;
  return getNumberFormat(locale, { style: "currency", currency }).format(value);
}

export function formatNumber(locale: string, value: number, maximumFractionDigits = 2) {
  if (!Number.isFinite(value)) return missingValue;
  return getNumberFormat(locale, { maximumFractionDigits }).format(value);
}

export function formatPercent(locale: string, percent: number, maximumFractionDigits = 2) {
  if (!Number.isFinite(percent)) return missingValue;
  return getNumberFormat(locale, { style: "percent", maximumFractionDigits }).format(percent / 100);
}

export function formatPrecise(locale: string, value: number, significantDigits = 12) {
  if (!Number.isFinite(value)) return missingValue;
  const magnitude = Math.abs(value);
  if (magnitude !== 0 && (magnitude >= 1e15 || magnitude < 1e-6)) {
    return getNumberFormat(locale, {
      notation: "scientific",
      maximumSignificantDigits: Math.min(significantDigits, 10),
    }).format(value);
  }
  return getNumberFormat(locale, { maximumSignificantDigits: significantDigits }).format(value);
}

export function toPlainNumber(value: number, significantDigits = 12) {
  if (!Number.isFinite(value)) return "";
  return String(Number(value.toPrecision(significantDigits)));
}

export function formatCompactCurrency(locale: string, currency: string, value: number) {
  if (!Number.isFinite(value)) return missingValue;
  return getNumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function getCurrencySymbol(locale: string, currency: string) {
  return (
    getNumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" })
      .formatToParts(0)
      .find(function isCurrencyPart<PartType extends Intl.NumberFormatPart>(
        part: Readonly<PartType>,
      ) {
        return part.type === "currency";
      })?.value ?? currency
  );
}

export function formatMonthsDuration(locale: string, totalMonths: number) {
  if (!Number.isFinite(totalMonths)) return missingValue;
  const rounded = Math.round(totalMonths);
  const years = Math.floor(rounded / 12);
  const months = rounded % 12;
  const parts: string[] = [];
  if (years > 0) {
    parts.push(
      getNumberFormat(locale, { style: "unit", unit: "year", unitDisplay: "long" }).format(years),
    );
  }
  if (months > 0 || years === 0) {
    parts.push(
      getNumberFormat(locale, { style: "unit", unit: "month", unitDisplay: "long" }).format(months),
    );
  }
  return parts.join(" ");
}
