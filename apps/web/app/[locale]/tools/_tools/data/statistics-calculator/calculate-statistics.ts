import type { HistogramBin } from "../shared/describe-numbers";

import { binValues, quantileOfSorted, sortNumbers } from "../shared/describe-numbers";

export interface WeightedValue {
  readonly value: number;
  readonly weight: number;
}

const numberPattern = /[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?/gu;

export function parseNumberList(text: string): number[] {
  return Array.from(text.matchAll(numberPattern), function toNumber<
    MatchType extends RegExpExecArray,
  >(match: Readonly<MatchType>) {
    return Number(match[0]);
  }).filter(function filterIsFinite(entryValue) {
    return Number.isFinite(entryValue);
  });
}

export function parseWeightedValues(text: string): WeightedValue[] {
  return text.split(/\r?\n|;/u).flatMap(function parseLine(line) {
    const [value, weight] = parseNumberList(line);
    return value === undefined || weight === undefined ? [] : [{ value, weight }];
  });
}

export interface Statistics {
  readonly count: number;
  readonly geometricMean: number;
  readonly harmonicMean: number;
  readonly histogram: readonly HistogramBin[];
  readonly interquartileRange: number;
  readonly kurtosis: number;
  readonly lowerFence: number;
  readonly max: number;
  readonly mean: number;
  readonly median: number;
  readonly min: number;
  readonly modes: readonly number[];
  readonly outliers: readonly number[];
  readonly percentiles: Array<{ readonly percentile: number; readonly value: number }>;
  readonly populationStandardDeviation: number;
  readonly populationVariance: number;
  readonly q1: number;
  readonly q3: number;
  readonly range: number;
  readonly sampleStandardDeviation: number;
  readonly sampleVariance: number;
  readonly skewness: number;
  readonly standardError: number;
  readonly sum: number;
  readonly upperFence: number;
  readonly weightedMean: number | undefined;
  readonly weightSum: number | undefined;
}

const reportedPercentiles = [10, 25, 50, 75, 90, 95, 99] as const;

export function calculateStatistics(
  values: readonly number[],
  weights?: readonly number[],
): Statistics | undefined {
  const count = values.length;
  if (count === 0) return undefined;
  const sorted = Array.from(sortNumbers(values));
  let sum = 0;
  for (const value of sorted) sum += value;
  const mean = sum / count;
  let secondMoment = 0;
  let thirdMoment = 0;
  let fourthMoment = 0;
  for (const value of sorted) {
    const deviation = value - mean;
    secondMoment += deviation ** 2;
    thirdMoment += deviation ** 3;
    fourthMoment += deviation ** 4;
  }
  const populationVariance = secondMoment / count;
  const sampleVariance = count > 1 ? secondMoment / (count - 1) : Number.NaN;
  const sampleStandardDeviation = Math.sqrt(sampleVariance);
  const q1 = quantileOfSorted(sorted, 0.25);
  const q3 = quantileOfSorted(sorted, 0.75);
  const interquartileRange = q3 - q1;
  const lowerFence = q1 - 1.5 * interquartileRange;
  const upperFence = q3 + 1.5 * interquartileRange;

  const frequencies = new Map<number, number>();
  for (const value of sorted) frequencies.set(value, (frequencies.get(value) ?? 0) + 1);
  let highestFrequency = 0;
  for (const frequency of frequencies.values())
    highestFrequency = Math.max(highestFrequency, frequency);
  const modes =
    highestFrequency > 1
      ? [...frequencies.entries()]
          .filter(function isMode(entry: readonly [number, number]) {
            return entry[1] === highestFrequency;
          })
          .map(function toValue(entry: readonly [number, number]) {
            return entry[0];
          })
      : [];

  const allPositive = sorted.every(function isPositive(value) {
    return value > 0;
  });
  let logSum = 0;
  let reciprocalSum = 0;
  for (const value of sorted) {
    logSum += Math.log(value);
    reciprocalSum += 1 / value;
  }

  const sampleSkewness =
    count > 2 && secondMoment > 0
      ? ((Math.sqrt(count * (count - 1)) / (count - 2)) * (thirdMoment / count)) /
        populationVariance ** 1.5
      : Number.NaN;
  const kurtosis =
    count > 3 && secondMoment > 0
      ? ((count + 1) * count * (count - 1) * fourthMoment) /
          ((count - 2) * (count - 3) * secondMoment ** 2) -
        (3 * (count - 1) ** 2) / ((count - 2) * (count - 3))
      : Number.NaN;

  let weightedMean: number | undefined;
  let weightSum: number | undefined;
  if (weights?.length === count) {
    weightSum = 0;
    let weightedTotal = 0;
    for (const [index, value] of values.entries()) {
      const weight = weights[index] ?? 0;
      weightSum += weight;
      weightedTotal += value * weight;
    }
    weightedMean = weightSum === 0 ? Number.NaN : weightedTotal / weightSum;
  }

  const min = sorted[0] ?? Number.NaN;
  const max = sorted.at(-1) ?? Number.NaN;
  return {
    count,
    sum,
    mean,
    weightedMean,
    weightSum,
    median: quantileOfSorted(sorted, 0.5),
    modes,
    min,
    max,
    range: max - min,
    populationVariance,
    sampleVariance,
    populationStandardDeviation: Math.sqrt(populationVariance),
    sampleStandardDeviation,
    standardError: sampleStandardDeviation / Math.sqrt(count),
    q1,
    q3,
    interquartileRange,
    lowerFence,
    upperFence,
    outliers: sorted.filter(function isOutlier(value) {
      return value < lowerFence || value > upperFence;
    }),
    percentiles: reportedPercentiles.map(function toPercentile(percentile) {
      return { percentile, value: quantileOfSorted(sorted, percentile / 100) };
    }),
    geometricMean: allPositive ? Math.exp(logSum / count) : Number.NaN,
    harmonicMean: allPositive ? count / reciprocalSum : Number.NaN,
    skewness: sampleSkewness,
    kurtosis,
    histogram: binValues(sorted, Math.min(20, Math.max(1, Math.ceil(Math.log2(count) + 1)))),
  };
}
