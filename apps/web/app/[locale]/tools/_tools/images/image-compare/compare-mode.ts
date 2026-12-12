export const compareModes = ["slider", "side-by-side", "overlay", "difference", "blink"] as const;
export type CompareMode = (typeof compareModes)[number];

export interface PreparedPair {
  readonly first: ImageData;
  readonly height: number;
  readonly second: ImageData;
  readonly width: number;
}
