/** A GIF palette: up to 256 colors as `[red, green, blue]` or `[red, green, blue, alpha]`. */
type Palette = readonly (readonly number[])[];

function nearestColor(palette: Palette, red: number, green: number, blue: number) {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [index, color] of palette.entries()) {
    const redDifference = red - (color[0] ?? 0);
    const greenDifference = green - (color[1] ?? 0);
    const blueDifference = blue - (color[2] ?? 0);
    const distance =
      redDifference * redDifference * 2 +
      greenDifference * greenDifference * 4 +
      blueDifference * blueDifference * 3;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
      if (distance === 0) break;
    }
  }
  return best;
}

function clampByte(value: number) {
  return Math.min(255, Math.max(0, value));
}

/**
 * Maps RGBA pixels to palette indices with Floyd–Steinberg error diffusion, which trades banding
 * in gradients for fine noise. `strength`, from 0 to 1, scales how much error spreads.
 */
export function ditherToPalette(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  palette: Palette,
  strength = 1,
) {
  const indices = new Uint8Array(width * height);
  const working = Float32Array.from(rgba);
  const cache = new Map<number, number>();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      const offset = pixel * 4;
      const red = clampByte(working[offset] ?? 0);
      const green = clampByte(working[offset + 1] ?? 0);
      const blue = clampByte(working[offset + 2] ?? 0);
      const key = (Math.round(red) << 16) | (Math.round(green) << 8) | Math.round(blue);
      let index = cache.get(key);
      if (index === undefined) {
        index = nearestColor(palette, red, green, blue);
        cache.set(key, index);
      }
      indices[pixel] = index;
      const chosen = palette[index] ?? [0, 0, 0];
      const errors = [
        (red - (chosen[0] ?? 0)) * strength,
        (green - (chosen[1] ?? 0)) * strength,
        (blue - (chosen[2] ?? 0)) * strength,
      ] as const;
      for (const [deltaX, deltaY, weight] of [
        [1, 0, 7 / 16],
        [-1, 1, 3 / 16],
        [0, 1, 5 / 16],
        [1, 1, 1 / 16],
      ] as const) {
        const neighborX = x + deltaX;
        const neighborY = y + deltaY;
        if (neighborX < 0 || neighborX >= width || neighborY >= height) continue;
        const neighborOffset = (neighborY * width + neighborX) * 4;
        for (const [channel, error] of errors.entries()) {
          working[neighborOffset + channel] =
            (working[neighborOffset + channel] ?? 0) + error * weight;
        }
      }
    }
  }
  return indices;
}
