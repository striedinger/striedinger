import { ssim } from "ssim.js";

import { comparePixels } from "./compare-pixels";

export type CompareRequest =
  | {
      first: Uint8ClampedArray<ArrayBuffer>;
      height: number;
      kind: "load";
      second: Uint8ClampedArray<ArrayBuffer>;
      width: number;
    }
  | { amplification: number; kind: "diff"; tolerance: number };

export type CompareResponse =
  | { kind: "load"; similarity: number }
  | {
      diff: Uint8ClampedArray<ArrayBuffer>;
      differingPixels: number;
      kind: "diff";
      totalPixels: number;
    };

let loadedPair: {
  first: Uint8ClampedArray<ArrayBuffer>;
  height: number;
  second: Uint8ClampedArray<ArrayBuffer>;
  width: number;
} | null = null;

/**
 * Keeps the pair of images being compared and answers questions about them: `load` stores the
 * pair and measures their structural similarity, `diff` counts and draws differing pixels.
 */
export function runComparison(request: CompareRequest): Promise<CompareResponse> {
  try {
    return Promise.resolve(answerComparison(request));
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

function answerComparison(request: CompareRequest): CompareResponse {
  if (request.kind === "load") {
    loadedPair = request;
    const { mssim } = ssim(
      { colorSpace: "srgb", data: request.first, height: request.height, width: request.width },
      { colorSpace: "srgb", data: request.second, height: request.height, width: request.width },
      { maxSize: 512 },
    );
    return { kind: "load", similarity: mssim };
  }
  if (!loadedPair) throw new Error("No images to compare.");
  const result = comparePixels(
    loadedPair.first,
    loadedPair.second,
    request.tolerance,
    request.amplification,
  );
  return { kind: "diff", ...result };
}
