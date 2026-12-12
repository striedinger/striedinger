function luminance(pixels: Readonly<Uint8ClampedArray>, offset: number) {
  return (
    0.299 * (pixels[offset] ?? 255) +
    0.587 * (pixels[offset + 1] ?? 255) +
    0.114 * (pixels[offset + 2] ?? 255)
  );
}

export function diffPixels(
  first: Readonly<Uint8ClampedArray>,
  second: Readonly<Uint8ClampedArray>,
  threshold = 48,
) {
  const pixelCount = Math.min(first.length, second.length) / 4;
  const mask = new Uint8Array(pixelCount);
  let changed = 0;
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4;
    const difference = Math.max(
      Math.abs((first[offset] ?? 0) - (second[offset] ?? 0)),
      Math.abs((first[offset + 1] ?? 0) - (second[offset + 1] ?? 0)),
      Math.abs((first[offset + 2] ?? 0) - (second[offset + 2] ?? 0)),
    );
    if (difference > threshold) {
      mask[pixel] = 1;
      changed += 1;
    }
  }
  return { changed, mask, ratio: pixelCount === 0 ? 0 : changed / pixelCount };
}

export function overlayPixels(
  first: Readonly<Uint8ClampedArray>,
  second: Readonly<Uint8ClampedArray>,
) {
  const output = new Uint8ClampedArray(Math.min(first.length, second.length));
  for (let offset = 0; offset < output.length; offset += 4) {
    const firstLight = luminance(first, offset) / 255;
    const secondLight = luminance(second, offset) / 255;
    output[offset] = 255 * secondLight;
    output[offset + 1] = 255 * firstLight * secondLight;
    output[offset + 2] = 255 * firstLight;
    output[offset + 3] = 255;
  }
  return output;
}

export function highlightDifferences(
  first: Readonly<Uint8ClampedArray>,
  mask: Readonly<Uint8Array>,
) {
  const output = new Uint8ClampedArray(first.length);
  for (let pixel = 0; pixel < mask.length; pixel += 1) {
    const offset = pixel * 4;
    if (mask[pixel] === 1) {
      output.set([255, 45, 85, 255], offset);
      continue;
    }
    const faded = 255 - (255 - luminance(first, offset)) * 0.25;
    output.set([faded, faded, faded, 255], offset);
  }
  return output;
}

export function alignPages(firstCount: number, secondCount: number, offset: number) {
  const pairs: { readonly first: number | null; readonly second: number | null }[] = [];
  const start = offset > 0 ? -offset : 0;
  const end = Math.max(firstCount, secondCount - offset);
  for (let index = start; index < end; index += 1) {
    const second = index + offset;
    pairs.push({
      first: index >= 0 && index < firstCount ? index : null,
      second: second >= 0 && second < secondCount ? second : null,
    });
  }
  return pairs;
}
