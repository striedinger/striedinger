interface PixelDifference {
  readonly diff: Readonly<Uint8ClampedArray<ArrayBuffer>>;
  readonly differingPixels: number;
  readonly totalPixels: number;
}

export function comparePixels(
  first: Readonly<Uint8ClampedArray>,
  second: Readonly<Uint8ClampedArray>,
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

export function getComparisonSize(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    height: Math.max(1, Math.round(height * scale)),
    width: Math.max(1, Math.round(width * scale)),
  };
}
