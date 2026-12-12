export type PercentDirection = "increase" | "decrease";

export function percentOf(percent: number, value: number) {
  return (value * percent) / 100;
}

export function whatPercent(part: number, whole: number) {
  return whole === 0 ? Number.NaN : (part / whole) * 100;
}

export function percentChange(from: number, to: number) {
  return from === 0 ? Number.NaN : ((to - from) / Math.abs(from)) * 100;
}

export function percentDifference(first: number, second: number) {
  const mean = (Math.abs(first) + Math.abs(second)) / 2;
  if (mean === 0) return first === second ? 0 : Number.NaN;
  return (Math.abs(first - second) / mean) * 100;
}

function signedFactor(percent: number, direction: PercentDirection) {
  return 1 + (direction === "increase" ? percent : -percent) / 100;
}

export function applyPercent(value: number, percent: number, direction: PercentDirection) {
  return value * signedFactor(percent, direction);
}

export function reversePercent(finalValue: number, percent: number, direction: PercentDirection) {
  const factor = signedFactor(percent, direction);
  return factor === 0 ? Number.NaN : finalValue / factor;
}
