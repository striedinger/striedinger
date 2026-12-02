import { getNumberFormat } from "../../../../../../lib/intl-cache";

/** Currencies offered by the money calculators, as ISO 4217 codes. */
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

/** The currency a locale most likely means when it says “price”. */
export function getDefaultCurrency(locale: string) {
  return localeCurrencies[locale] ?? "USD";
}

const missingValue = "—";

/** Formats an amount of money in the UI locale, or a dash when it is not a finite number. */
export function formatCurrency(locale: string, currency: string, value: number) {
  if (!Number.isFinite(value)) return missingValue;
  return getNumberFormat(locale, { style: "currency", currency }).format(value);
}

/** How many decimals a currency uses, such as 2 for USD and 0 for JPY. */
export function getCurrencyFractionDigits(locale: string, currency: string) {
  return (
    getNumberFormat(locale, { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

/** Formats a plain number in the UI locale, or a dash when it is not a finite number. */
export function formatNumber(locale: string, value: number, maximumFractionDigits = 2) {
  if (!Number.isFinite(value)) return missingValue;
  return getNumberFormat(locale, { maximumFractionDigits }).format(value);
}

/** Formats a percentage given in percent units (`12.5` is 12.5%) in the UI locale. */
export function formatPercent(locale: string, percent: number, maximumFractionDigits = 2) {
  if (!Number.isFinite(percent)) return missingValue;
  return getNumberFormat(locale, { style: "percent", maximumFractionDigits }).format(percent / 100);
}

/** Formats a number with up to `significantDigits` digits, switching to scientific notation for extremes. */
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

/** A plain, locale-free rendering of a number for copying into other apps and CSV files. */
export function toPlainNumber(value: number, significantDigits = 12) {
  if (!Number.isFinite(value)) return "";
  return String(Number(value.toPrecision(significantDigits)));
}

/** A short money label for chart axes, such as `$1.2M`. */
export function formatCompactCurrency(locale: string, currency: string, value: number) {
  if (!Number.isFinite(value)) return missingValue;
  return getNumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

/** The narrow symbol of a currency in the UI locale, such as `$` or `€`. */
export function getCurrencySymbol(locale: string, currency: string) {
  return (
    getNumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" })
      .formatToParts(0)
      .find(function isCurrencyPart(part) {
        return part.type === "currency";
      })?.value ?? currency
  );
}

/** A length of time such as “5 years 3 months” in the UI language, from a count of months. */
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
