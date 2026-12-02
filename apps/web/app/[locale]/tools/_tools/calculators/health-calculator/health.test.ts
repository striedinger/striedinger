import { describe, expect, it } from "vitest";

import {
  basalMetabolicRate,
  bmiCategory,
  bodyMassIndex,
  caloriesForGoal,
  evenSplits,
  formatDuration,
  healthyWeightRange,
  macroGrams,
  parseDuration,
  predictRaceTime,
} from "./health";

describe("BMI", function () {
  it("computes BMI, its category, and the healthy range", function () {
    const bmi = bodyMassIndex(70, 175);
    expect(bmi).toBeCloseTo(22.857, 3);
    expect(bmiCategory(bmi)).toBe("healthy");
    expect(bmiCategory(18.4)).toBe("underweight");
    expect(bmiCategory(30)).toBe("obesity-1");
    expect(bmiCategory(41)).toBe("obesity-3");
    const range = healthyWeightRange(175);
    expect(range.minimum).toBeCloseTo(56.66, 2);
    expect(range.maximum).toBeCloseTo(76.26, 2);
    expect(bodyMassIndex(70, 0)).toBeNaN();
  });
});

describe("calories", function () {
  it("uses the Mifflin–St Jeor equation", function () {
    expect(basalMetabolicRate("male", 80, 180, 30)).toBe(1780);
    expect(basalMetabolicRate("female", 60, 165, 25)).toBeCloseTo(1345.25, 2);
  });

  it("adjusts calories for a weekly goal and splits macros", function () {
    expect(caloriesForGoal(2500, -0.5)).toBe(1950);
    const macros = macroGrams(2000, "balanced");
    expect(macros.protein).toBe(150);
    expect(macros.carbs).toBe(200);
    expect(macros.fat).toBeCloseTo(66.67, 2);
  });
});

describe("pace", function () {
  it("parses and formats durations", function () {
    expect(parseDuration("1:02:03")).toBe(3723);
    expect(parseDuration("25:30")).toBe(1530);
    expect(parseDuration("90")).toBe(90);
    expect(parseDuration("1:x")).toBeNaN();
    expect(formatDuration(3723)).toBe("1:02:03");
    expect(formatDuration(330)).toBe("5:30");
  });

  it("predicts race times with Riegel's formula", function () {
    expect(formatDuration(predictRaceTime(25 * 60, 5, 10))).toBe("52:07");
    expect(formatDuration(predictRaceTime(50 * 60, 10, 42.195))).toBe("3:50:01");
  });

  it("builds even splits ending at the full distance", function () {
    const splits = evenSplits(5, 300);
    expect(splits).toHaveLength(5);
    expect(splits.at(-1)).toEqual({ distance: 5, time: 1500 });
    const half = evenSplits(21.0975, 300);
    expect(half).toHaveLength(22);
    expect(half.at(-1)?.time).toBeCloseTo(6329.25, 2);
  });
});
