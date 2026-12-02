/** Treats an empty or invalid numeric field as zero. */
export function finiteOrZero(value: number) {
  return Number.isFinite(value) ? value : 0;
}
