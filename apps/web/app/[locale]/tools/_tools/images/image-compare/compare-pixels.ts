interface PixelDifference {
  /** The difference image: each channel's absolute difference, amplified, on opaque black. */
  diff: Uint8ClampedArray<ArrayBuffer>;
  differingPixels: number;
  totalPixels: number;
}

/**
 * Compares two RGBA buffers of the same size. A pixel differs when any channel differs by more
 * than `tolerance` (0–255); `amplification` brightens small differences in the image.
 */
export function comparePixels(
  first: Uint8ClampedArray,
  second: Uint8ClampedArray,
  tolerance: number,
  amplification: number,
): PixelDifference {
  const length = Math.min(first.length, second.length);
  const diff = new Uint8ClampedArray(length);
  let differingPixels = 0;
  for (let index = 0; index < length; index += 4) {
    const red = Math.abs((first[index] ?? 0) - (second[index] ?? 0));
    const green = Math.abs((first[index + 1] ?? 0) - (second[index + 1] ?? 0));
    const blue = Math.abs((first[index + 2] ?? 0) - (second[index + 2] ?? 0));
    const alpha = Math.abs((first[index + 3] ?? 0) - (second[index + 3] ?? 0));
    if (Math.max(red, green, blue, alpha) > tolerance) differingPixels += 1;
    diff[index] = Math.max(red, alpha) * amplification;
    diff[index + 1] = Math.max(green, alpha) * amplification;
    diff[index + 2] = Math.max(blue, alpha) * amplification;
    diff[index + 3] = 255;
  }
  return { diff, differingPixels, totalPixels: length / 4 };
}

/** The size both images are compared at: the first image's, scaled so its longest side is at most `maxSide`. */
export function getComparisonSize(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    height: Math.max(1, Math.round(height * scale)),
    width: Math.max(1, Math.round(width * scale)),
  };
}
