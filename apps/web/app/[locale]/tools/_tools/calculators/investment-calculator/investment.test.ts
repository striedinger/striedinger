import { describe, expect, it } from "vitest";

import {
  compoundAnnualGrowthRate,
  doublingTime,
  inflationImpact,
  monthlySavingNeeded,
  monthsToReachGoal,
  returnOnInvestment,
  simpleInterest,
  simulateGrowth,
} from "./investment";

const noContributions = {
  contribution: 0,
  contributionGrowthPercent: 0,
  contributionFrequency: "monthly",
  contributionTiming: "end",
} as const;

describe("simulateGrowth", function () {
  it("matches closed-form compound interest at each frequency", function () {
    const base = { principal: 1000, annualRatePercent: 5, years: 10, ...noContributions };
    expect(simulateGrowth({ ...base, compounding: "annually" }).finalBalance).toBeCloseTo(
      1628.89,
      2,
    );
    expect(simulateGrowth({ ...base, compounding: "monthly" }).finalBalance).toBeCloseTo(
      1647.01,
      2,
    );
    expect(simulateGrowth({ ...base, compounding: "continuously" }).finalBalance).toBeCloseTo(
      1648.72,
      2,
    );
  });

  it("adds monthly contributions at the end or start of each month", function () {
    const base = {
      principal: 0,
      annualRatePercent: 6,
      years: 10,
      compounding: "monthly",
      contribution: 100,
      contributionGrowthPercent: 0,
      contributionFrequency: "monthly",
    } as const;
    const end = simulateGrowth({ ...base, contributionTiming: "end" });
    expect(end.finalBalance).toBeCloseTo(16_387.93, 2);
    expect(end.totalContributions).toBeCloseTo(12_000, 8);
    const start = simulateGrowth({ ...base, contributionTiming: "start" });
    expect(start.finalBalance).toBeCloseTo(16_387.93 * 1.005, 1);
  });

  it("computes a SIP with an annual step-up", function () {
    const sip = simulateGrowth({
      principal: 0,
      annualRatePercent: 12,
      years: 10,
      compounding: "monthly",
      contribution: 5000,
      contributionGrowthPercent: 0,
      contributionFrequency: "monthly",
      contributionTiming: "start",
    });
    expect(sip.finalBalance).toBeCloseTo(1_161_695.38, 0);
    const steppedUp = simulateGrowth({
      principal: 0,
      annualRatePercent: 0,
      years: 2,
      compounding: "monthly",
      contribution: 1000,
      contributionGrowthPercent: 10,
      contributionFrequency: "monthly",
      contributionTiming: "start",
    });
    expect(steppedUp.years[1]?.contributions).toBeCloseTo(13_200, 8);
  });

  it("summarizes each year so the totals add up", function () {
    const result = simulateGrowth({
      principal: 500,
      annualRatePercent: 7,
      years: 3,
      compounding: "quarterly",
      contribution: 1200,
      contributionGrowthPercent: 0,
      contributionFrequency: "yearly",
      contributionTiming: "end",
    });
    const principalByYear = result.years.map(function principalLeft(year) {
      return year.balance - year.totalContributions - year.totalInterest;
    });
    expect(principalByYear.at(-1)).toBeCloseTo(500, 8);
    expect(result.years.at(-1)).toMatchObject({ totalContributions: 3600 });
  });
});

describe("other investment formulas", function () {
  it("computes simple interest", function () {
    expect(simpleInterest(1000, 5, 3)).toEqual({ interest: 150, total: 1150 });
  });

  it("solves savings goals both ways", function () {
    const monthly = monthlySavingNeeded(10_000, 1000, 5, 36);
    expect(monthly).toBeCloseTo(228.07, 2);
    expect(monthsToReachGoal(10_000, 1000, 5, monthly)).toBe(36);
    expect(monthsToReachGoal(1200, 0, 0, 100)).toBe(12);
    expect(monthsToReachGoal(1000, 0, 0, 0)).toBe(Infinity);
    expect(monthlySavingNeeded(1000, 2000, 5, 12)).toBe(0);
  });

  it("estimates and computes doubling time", function () {
    const result = doublingTime(8);
    expect(result.ruleOf72).toBe(9);
    expect(result.exact).toBeCloseTo(9.006, 3);
  });

  it("computes CAGR and ROI", function () {
    expect(compoundAnnualGrowthRate(100, 200, 5)).toBeCloseTo(14.8698, 4);
    const roi = returnOnInvestment(1000, 1500, 2);
    expect(roi.gain).toBe(500);
    expect(roi.roi).toBe(50);
    expect(roi.annualized).toBeCloseTo(22.4745, 4);
  });

  it("projects inflation", function () {
    const result = inflationImpact(100, 3, 10);
    expect(result.futureCost).toBeCloseTo(134.39, 2);
    expect(result.purchasingPower).toBeCloseTo(74.41, 2);
  });
});
