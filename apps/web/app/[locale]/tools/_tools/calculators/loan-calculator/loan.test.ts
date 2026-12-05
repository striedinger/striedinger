import { describe, expect, it } from "vitest";

import { amortize, levelPayment, paymentDate, summarizeByYear } from "./loan";

describe("levelPayment", function () {
  it("matches the standard annuity formula", function () {
    expect(levelPayment(200_000, 0.06 / 12, 360)).toBeCloseTo(1199.1, 2);
    expect(levelPayment(12_000, 0, 12)).toBe(1000);
  });
});

describe("amortize", function () {
  it("pays the loan off on schedule", function () {
    const result = amortize({
      principal: 200_000,
      annualRatePercent: 6,
      termPeriods: 360,
      perYear: 12,
      extraPayment: 0,
    });
    expect(result.rows).toHaveLength(360);
    expect(result.totalInterest).toBeCloseTo(231_676.38, 0);
    expect(result.rows.at(-1)?.balance).toBeCloseTo(0, 6);
    expect(result.rows[0]?.interest).toBeCloseTo(1000, 6);
  });

  it("shortens the loan and saves interest with extra payments", function () {
    const base = { principal: 200_000, annualRatePercent: 6, termPeriods: 360, perYear: 12 };
    const regular = amortize({ ...base, extraPayment: 0 });
    const faster = amortize({ ...base, extraPayment: 200 });
    expect(faster.rows.length).toBeLessThan(regular.rows.length);
    expect(faster.rows.length).toBe(252);
    expect(faster.totalInterest).toBeLessThan(regular.totalInterest - 70_000);
  });

  it("charges mortgage insurance until the balance reaches the threshold", function () {
    const result = amortize({
      principal: 180_000,
      annualRatePercent: 6,
      termPeriods: 360,
      perYear: 12,
      extraPayment: 0,
      pmiPerPeriod: 75,
      pmiUntilBalance: 160_000,
    });
    const lastInsured = result.rows.findLastIndex(function hasPmi(row) {
      return row.pmi > 0;
    });
    expect(result.rows[lastInsured]?.balance).toBeLessThanOrEqual(160_000);
    expect(result.rows[lastInsured - 1]?.balance).toBeGreaterThan(160_000);
    expect(result.totalPmi).toBe((lastInsured + 1) * 75);
  });

  it("returns no schedule for an empty loan", function () {
    expect(
      amortize({
        principal: 0,
        annualRatePercent: 5,
        termPeriods: 12,
        perYear: 12,
        extraPayment: 0,
      }).rows,
    ).toHaveLength(0);
  });
});

describe("summarizeByYear", function () {
  it("groups payments into loan years", function () {
    const { rows } = amortize({
      principal: 10_000,
      annualRatePercent: 5,
      termPeriods: 24,
      perYear: 12,
      extraPayment: 0,
    });
    const years = summarizeByYear(rows, 12);
    expect(years).toHaveLength(2);
    const totalPrincipal = years.reduce(function addPrincipal(sum, year) {
      return sum + year.principal;
    }, 0);
    expect(totalPrincipal).toBeCloseTo(10_000, 6);
    const balances = years.map(function yearEndBalance(year) {
      return year.balance;
    });
    expect(balances.at(-1)).toBeCloseTo(0, 6);
  });
});

describe("paymentDate", function () {
  it("keeps the payment day and clamps it to short months", function () {
    const first = new Date(2026, 0, 31);
    expect(paymentDate(first, 2, "monthly").getDate()).toBe(28);
    expect(paymentDate(first, 3, "monthly").getMonth()).toBe(2);
    expect(paymentDate(first, 3, "monthly").getDate()).toBe(31);
    expect(paymentDate(first, 2, "biweekly").getDate()).toBe(14);
  });
});
