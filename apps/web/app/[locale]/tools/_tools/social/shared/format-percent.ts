/** Formats a 0–1 fraction as a whole percentage for slider rows. */
export function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}
