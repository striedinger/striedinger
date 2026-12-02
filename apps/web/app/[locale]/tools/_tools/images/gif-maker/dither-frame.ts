/**
 * Maps RGBA pixels to palette indices, spreading each pixel's rounding error to its neighbors
 * with Floyd–Steinberg dithering when asked. Pixels under half opacity take the transparent
 * index when there is one.
 */
export function indexFrame(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  palette: readonly (readonly number[])[],
  { dither, transparentIndex }: { dither: boolean; transparentIndex: number },
) {
  const indices = new Uint8Array(width * height);
  const errors = dither ? new Float32Array(width * height * 3) : undefined;
  const cache = new Map<number, number>();

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      if (transparentIndex >= 0 && (pixels[pixel * 4 + 3] ?? 0) < 128) {
        indices[pixel] = transparentIndex;
        continue;
      }
      const red = clampChannel((pixels[pixel * 4] ?? 0) + (errors?.[pixel * 3] ?? 0));
      const green = clampChannel((pixels[pixel * 4 + 1] ?? 0) + (errors?.[pixel * 3 + 1] ?? 0));
      const blue = clampChannel((pixels[pixel * 4 + 2] ?? 0) + (errors?.[pixel * 3 + 2] ?? 0));
      const key = (red << 16) | (green << 8) | blue;
      let index = cache.get(key);
      if (index === undefined) {
        index = findNearest(palette, red, green, blue, transparentIndex);
        cache.set(key, index);
      }
      indices[pixel] = index;
      if (!errors) continue;
      const chosen = palette[index] ?? [0, 0, 0];
      const errorRed = red - (chosen[0] ?? 0);
      const errorGreen = green - (chosen[1] ?? 0);
      const errorBlue = blue - (chosen[2] ?? 0);
      spread(errors, width, height, x + 1, y, errorRed, errorGreen, errorBlue, 7 / 16);
      spread(errors, width, height, x - 1, y + 1, errorRed, errorGreen, errorBlue, 3 / 16);
      spread(errors, width, height, x, y + 1, errorRed, errorGreen, errorBlue, 5 / 16);
      spread(errors, width, height, x + 1, y + 1, errorRed, errorGreen, errorBlue, 1 / 16);
    }
  }
  return indices;
}

function clampChannel(value: number) {
  return Math.min(255, Math.max(0, Math.round(value)));
}

function spread(
  errors: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  red: number,
  green: number,
  blue: number,
  weight: number,
) {
  if (x < 0 || x >= width || y >= height) return;
  const offset = (y * width + x) * 3;
  errors[offset] = (errors[offset] ?? 0) + red * weight;
  errors[offset + 1] = (errors[offset + 1] ?? 0) + green * weight;
  errors[offset + 2] = (errors[offset + 2] ?? 0) + blue * weight;
}

function findNearest(
  palette: readonly (readonly number[])[],
  red: number,
  green: number,
  blue: number,
  skipIndex: number,
) {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [index, color] of palette.entries()) {
    if (index === skipIndex) continue;
    const distance =
      ((color[0] ?? 0) - red) ** 2 + ((color[1] ?? 0) - green) ** 2 + ((color[2] ?? 0) - blue) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}
