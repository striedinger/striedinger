/**
 * The value below which a fraction of sorted values falls, interpolating linearly between the
 * closest ranks (the inclusive method of Excel's `PERCENTILE.INC` and R's default type 7).
 */
export function quantileOfSorted(sorted: readonly number[], fraction: number) {
  if (sorted.length === 0) return Number.NaN;
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, fraction));
  const lowerIndex = Math.floor(position);
  const lower = sorted[lowerIndex] ?? Number.NaN;
  const upper = sorted[Math.min(sorted.length - 1, lowerIndex + 1)] ?? lower;
  return lower + (upper - lower) * (position - lowerIndex);
}

/** Sorts numbers ascending without mutating the input. */
export function sortNumbers(values: readonly number[]) {
  return Float64Array.from(values).toSorted();
}

export interface NumberSummary {
  count: number;
  /** Values beyond 1.5 × IQR from the quartiles. */
  lowerFence: number;
  max: number;
  mean: number;
  median: number;
  min: number;
  q1: number;
  q3: number;
  /** Sample standard deviation (n − 1), or `NaN` for fewer than two values. */
  standardDeviation: number;
  sum: number;
  upperFence: number;
}

/** Summarizes a list of numbers with the statistics a column profile or calculator shows. */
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

/** Rounds a step to 1, 2, or 5 times a power of ten, so axis ticks and bins read cleanly. */
export function niceStep(roughStep: number) {
  if (!Number.isFinite(roughStep) || roughStep <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;
  const multiplier = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * magnitude;
}

export interface HistogramBin {
  count: number;
  end: number;
  start: number;
}

/** Counts values into equal-width bins spanning their range. */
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
