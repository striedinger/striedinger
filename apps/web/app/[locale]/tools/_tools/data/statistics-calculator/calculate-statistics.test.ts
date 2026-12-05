import { describe, expect, it } from "vitest";

import { calculateStatistics, parseNumberList, parseWeightedValues } from "./calculate-statistics";

describe("parsing", function () {
  it("reads numbers separated by anything", function () {
    expect(parseNumberList("1, 2;3\n-4.5 +6e2\t.5 abc 7.")).toEqual([1, 2, 3, -4.5, 600, 0.5, 7]);
  });

  it("reads value and weight pairs per line", function () {
    expect(parseWeightedValues("90, 2\n80 3\nnot a pair\n70:1")).toEqual([
      { value: 90, weight: 2 },
      { value: 80, weight: 3 },
      { value: 70, weight: 1 },
    ]);
  });
});

describe("calculateStatistics", function () {
  it("matches known results for a small sample", function () {
    const result = calculateStatistics([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(result).toMatchObject({
      count: 8,
      sum: 40,
      mean: 5,
      median: 4.5,
      modes: [4],
      min: 2,
      max: 9,
      range: 7,
      populationVariance: 4,
      populationStandardDeviation: 2,
      q1: 4,
      q3: 5.5,
      interquartileRange: 1.5,
    });
    expect(result?.sampleVariance).toBeCloseTo(32 / 7);
    expect(result?.outliers).toEqual([9]);
    expect(result?.geometricMean).toBeCloseTo(4.6032, 3);
    expect(result?.harmonicMean).toBeCloseTo(4.2018, 3);
  });

  it("interpolates percentiles inclusively", function () {
    const result = calculateStatistics([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(result?.percentiles).toEqual([
      { percentile: 10, value: 1.9 },
      { percentile: 25, value: 3.25 },
      { percentile: 50, value: 5.5 },
      { percentile: 75, value: 7.75 },
      { percentile: 90, value: 9.1 },
      { percentile: 95, value: 9.549999999999999 },
      { percentile: 99, value: 9.91 },
    ]);
    expect(result?.modes).toEqual([]);
    expect(result?.skewness).toBeCloseTo(0);
  });

  it("computes the weighted mean and skips means undefined for non-positive values", function () {
    const result = calculateStatistics([90, 80, 70], [2, 3, 1]);
    expect(result?.weightedMean).toBeCloseTo(81.6667, 3);
    expect(result?.weightSum).toBe(6);
    expect(calculateStatistics([-1, 2])?.geometricMean).toBeNaN();
    expect(calculateStatistics([])).toBeUndefined();
  });

  it("measures skewness and builds a histogram covering every value", function () {
    const result = calculateStatistics([1, 1, 1, 2, 2, 3, 10]);
    expect(result?.skewness).toBeGreaterThan(1);
    const binned = result?.histogram.reduce(function total(sum, bin) {
      return sum + bin.count;
    }, 0);
    expect(binned).toBe(7);
  });
});
