import { ssim } from "ssim.js";

import { comparePixels } from "./compare-pixels";

export type CompareRequest =
  | {
      readonly first: Readonly<Uint8ClampedArray<ArrayBuffer>>;
      readonly height: number;
      readonly kind: "load";
      readonly second: Readonly<Uint8ClampedArray<ArrayBuffer>>;
      readonly width: number;
    }
  | { readonly amplification: number; readonly kind: "diff"; readonly tolerance: number };

export type CompareResponse =
  | { readonly kind: "load"; readonly similarity: number }
  | {
      readonly diff: Readonly<Uint8ClampedArray<ArrayBuffer>>;
      readonly differingPixels: number;
      readonly kind: "diff";
      readonly totalPixels: number;
    };

let loadedPair: {
  readonly first: Readonly<Uint8ClampedArray<ArrayBuffer>>;
  readonly height: number;
  readonly second: Readonly<Uint8ClampedArray<ArrayBuffer>>;
  readonly width: number;
} | null = null;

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
      { data: request.first, height: request.height, width: request.width },
      { data: request.second, height: request.height, width: request.width },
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
