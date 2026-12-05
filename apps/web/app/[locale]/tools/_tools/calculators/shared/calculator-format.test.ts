import { describe, expect, it } from "vitest";

import {
  formatCurrency,
  formatMonthsDuration,
  formatPercent,
  formatPrecise,
  getCurrencyFractionDigits,
  getDefaultCurrency,
  toPlainNumber,
} from "./calculator-format";

describe("calculator formatting", function () {
  it("defaults the currency from the UI language", function () {
    expect(getDefaultCurrency("en")).toBe("USD");
    expect(getDefaultCurrency("de")).toBe("EUR");
    expect(getDefaultCurrency("pt")).toBe("BRL");
    expect(getDefaultCurrency("zh")).toBe("CNY");
    expect(getDefaultCurrency("ja")).toBe("JPY");
  });

  it("formats money and percentages in the UI locale", function () {
    expect(formatCurrency("en", "USD", 1234.5)).toBe("$1,234.50");
    expect(formatCurrency("de", "EUR", 1234.5)).toBe("1.234,50\u00A0€");
    expect(formatCurrency("en", "USD", Number.NaN)).toBe("—");
    expect(formatPercent("en", 12.5)).toBe("12.5%");
    expect(getCurrencyFractionDigits("en", "JPY")).toBe(0);
  });

  it("removes floating-point noise and uses scientific notation for extremes", function () {
    expect(toPlainNumber(0.1 + 0.2)).toBe("0.3");
    expect(formatPrecise("en", 0.1 + 0.2)).toBe("0.3");
    expect(formatPrecise("en", 1.5e20)).toBe("1.5E20");
  });
});

describe("formatMonthsDuration", function () {
  it("spells out years and months in the UI language", function () {
    expect(formatMonthsDuration("en", 63)).toBe("5 years 3 months");
    expect(formatMonthsDuration("en", 24)).toBe("2 years");
    expect(formatMonthsDuration("en", 0)).toBe("0 months");
  });
});
