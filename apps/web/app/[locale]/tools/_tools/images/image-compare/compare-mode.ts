export const compareModes = ["slider", "side-by-side", "overlay", "difference", "blink"] as const;
export type CompareMode = (typeof compareModes)[number];

/** Two images drawn at the same comparison size. */
export interface PreparedPair {
  first: ImageData;
  height: number;
  second: ImageData;
  width: number;
}
