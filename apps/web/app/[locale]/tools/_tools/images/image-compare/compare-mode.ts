export const compareModes = ["slider", "side-by-side", "overlay", "difference", "blink"] as const;
export type CompareMode = (typeof compareModes)[number];

export interface PreparedPair {
  first: ImageData;
  height: number;
  second: ImageData;
  width: number;
}
