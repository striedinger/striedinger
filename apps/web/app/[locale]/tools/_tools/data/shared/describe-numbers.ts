export function quantileOfSorted(sorted: readonly number[], fraction: number) {
  if (sorted.length === 0) return Number.NaN;
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, fraction));
  const lowerIndex = Math.floor(position);
  const lower = sorted[lowerIndex] ?? Number.NaN;
  const upper = sorted[Math.min(sorted.length - 1, lowerIndex + 1)] ?? lower;
  return lower + (upper - lower) * (position - lowerIndex);
}

export function sortNumbers(values: readonly number[]) {
  return Float64Array.from(values).toSorted();
}

export interface NumberSummary {
  readonly count: number;
  readonly lowerFence: number;
  readonly max: number;
  readonly mean: number;
  readonly median: number;
  readonly min: number;
  readonly q1: number;
  readonly q3: number;
  readonly standardDeviation: number;
  readonly sum: number;
  readonly upperFence: number;
}

export function summarizeNumbers(values: readonly number[]): NumberSummary {
  const sorted = Array.from(sortNumbers(values));
  const count = sorted.length;
  let sum = 0;
  for (const value of sorted) sum += value;
  const mean = count ? sum / count : Number.NaN;
  let squaredDeviations = 0;
  for (const value of sorted) squaredDeviations += (value - mean) ** 2;
  const q1 = quantileOfSorted(sorted, 0.25);
  const q3 = quantileOfSorted(sorted, 0.75);
  const interquartileRange = q3 - q1;
  return {
    count,
    sum,
    mean,
    min: sorted[0] ?? Number.NaN,
    max: sorted.at(-1) ?? Number.NaN,
    median: quantileOfSorted(sorted, 0.5),
    q1,
    q3,
    standardDeviation: count > 1 ? Math.sqrt(squaredDeviations / (count - 1)) : Number.NaN,
    lowerFence: q1 - 1.5 * interquartileRange,
    upperFence: q3 + 1.5 * interquartileRange,
  };
}

export function niceStep(roughStep: number) {
  if (!Number.isFinite(roughStep) || roughStep <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;
  const multiplier = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * magnitude;
}

export interface HistogramBin {
  readonly count: number;
  readonly end: number;
  readonly start: number;
}

export function binValues(values: readonly number[], binCount: number): HistogramBin[] {
  if (values.length === 0) return [];
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const bins = Math.max(1, Math.floor(binCount));
  const width = max > min ? (max - min) / bins : 1;
  const result = Array.from({ length: max > min ? bins : 1 }, function createBin(_, index) {
    return { start: min + index * width, end: min + (index + 1) * width, count: 0 };
  });
  for (const value of values) {
    const index = Math.min(result.length - 1, Math.floor((value - min) / width));
    const bin = result[index];
    if (bin) bin.count += 1;
  }
  return result;
}
