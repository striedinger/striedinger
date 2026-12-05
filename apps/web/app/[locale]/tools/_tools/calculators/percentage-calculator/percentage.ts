/** Applies a percentage up or down. */
export type PercentDirection = "increase" | "decrease";

/** X% of Y. */
export function percentOf(percent: number, value: number) {
  return (value * percent) / 100;
}

/** What percent `part` is of `whole`. */
export function whatPercent(part: number, whole: number) {
  return whole === 0 ? Number.NaN : (part / whole) * 100;
}

/** The change from `from` to `to`, relative to the size of `from`. */
export function percentChange(from: number, to: number) {
  return from === 0 ? Number.NaN : ((to - from) / Math.abs(from)) * 100;
}

/** The difference between two values relative to their mean, so order does not matter. */
export function percentDifference(first: number, second: number) {
  const mean = (Math.abs(first) + Math.abs(second)) / 2;
  if (mean === 0) return first === second ? 0 : Number.NaN;
  return (Math.abs(first - second) / mean) * 100;
}

function signedFactor(percent: number, direction: PercentDirection) {
  return 1 + (direction === "increase" ? percent : -percent) / 100;
}

/** Adds or subtracts a percentage of a value. */
export function applyPercent(value: number, percent: number, direction: PercentDirection) {
  return value * signedFactor(percent, direction);
}

/** The original value before a percentage change produced `finalValue`. */
export function reversePercent(finalValue: number, percent: number, direction: PercentDirection) {
  const factor = signedFactor(percent, direction);
  return factor === 0 ? Number.NaN : finalValue / factor;
}
