import { describe, expect, it } from "vitest";

import { convertPay, freelanceRate } from "./salary";

const fullTime = { hoursPerWeek: 40, daysPerWeek: 5, weeksPerYear: 52 };

describe("convertPay", function () {
  it("converts an hourly wage to every period", function () {
    const pay = convertPay(25, "hourly", fullTime);
    expect(pay.yearly).toBe(52_000);
    expect(pay.monthly).toBeCloseTo(4333.33, 2);
    expect(pay.semimonthly).toBeCloseTo(2166.67, 2);
    expect(pay.biweekly).toBe(2000);
    expect(pay.weekly).toBe(1000);
    expect(pay.daily).toBe(200);
  });

  it("converts a salary to an hourly rate with unpaid weeks", function () {
    const pay = convertPay(48_000, "yearly", { ...fullTime, weeksPerYear: 48 });
    expect(pay.hourly).toBe(25);
    expect(pay.monthly).toBe(4000);
  });
});

describe("freelanceRate", function () {
  it("covers net income, taxes, expenses, and time off", function () {
    const result = freelanceRate({
      netIncome: 60_000,
      expenses: 6000,
      taxRatePercent: 25,
      hoursPerWeek: 40,
      daysPerWeek: 5,
      vacationWeeks: 4,
      holidays: 10,
      utilizationPercent: 75,
    });
    expect(result.revenue).toBe(86_000);
    expect(result.tax).toBe(20_000);
    expect(result.workingHours).toBe(1840);
    expect(result.billableHours).toBe(1380);
    expect(result.hourlyRate).toBeCloseTo(62.32, 2);
    expect(result.dayRate).toBeCloseTo(498.55, 2);
  });
});
