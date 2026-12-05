import type { RgbColor } from "../generators-shared/color-math";

export const paletteMethods = ["kmeans", "median-cut"] as const;
export type PaletteMethod = (typeof paletteMethods)[number];

export interface PaletteColor {
  color: RgbColor;
  /** The fraction of opaque pixels closest to this color, from 0 to 1. */
  share: number;
}

const maxIterations = 16;

/**
 * Finds an image's dominant colors from RGBA pixels, ignoring transparent ones, sorted from the
 * most to the least common. K-means groups similar pixels; median cut splits the color space.
 */
export function extractPalette(
  pixels: Uint8ClampedArray,
  colorCount: number,
  method: PaletteMethod,
): PaletteColor[] {
  const opaque = collectOpaquePixels(pixels);
  if (opaque.length === 0) return [];
  const palette =
    method === "kmeans" ? clusterKMeans(opaque, colorCount) : cutMedian(opaque, colorCount);
  return palette.toSorted(function byShare(first, second) {
    return second.share - first.share;
  });
}

function collectOpaquePixels(pixels: Uint8ClampedArray) {
  const opaque: number[] = [];
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    if ((pixels[index + 3] ?? 0) >= 128) {
      opaque.push(pixels[index] ?? 0, pixels[index + 1] ?? 0, pixels[index + 2] ?? 0);
    }
  }
  return new Float32Array(opaque);
}

/** A small seeded generator so the same image always yields the same palette. */
function createRandom(seed: number) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function distanceSquared(
  points: Float32Array,
  index: number,
  centers: Float64Array,
  center: number,
) {
  const red = (points[index] ?? 0) - (centers[center] ?? 0);
  const green = (points[index + 1] ?? 0) - (centers[center + 1] ?? 0);
  const blue = (points[index + 2] ?? 0) - (centers[center + 2] ?? 0);
  return red * red + green * green + blue * blue;
}

function clusterKMeans(points: Float32Array, requestedCount: number): PaletteColor[] {
  const pointCount = points.length / 3;
  const count = Math.min(requestedCount, pointCount);
  const random = createRandom(pointCount * 31 + requestedCount);
  const centers = new Float64Array(count * 3);
  const nearest = new Float64Array(pointCount).fill(Number.POSITIVE_INFINITY);
  const first = Math.floor(random() * pointCount) * 3;
  centers.set(points.subarray(first, first + 3), 0);

  for (let center = 1; center < count; center += 1) {
    let total = 0;
    for (let point = 0; point < pointCount; point += 1) {
      const distance = distanceSquared(points, point * 3, centers, (center - 1) * 3);
      if (distance < (nearest[point] ?? 0)) nearest[point] = distance;
      total += nearest[point] ?? 0;
    }
    let target = random() * total;
    let chosen = pointCount - 1;
    for (let point = 0; point < pointCount; point += 1) {
      target -= nearest[point] ?? 0;
      if (target <= 0) {
        chosen = point;
        break;
      }
    }
    centers.set(points.subarray(chosen * 3, chosen * 3 + 3), center * 3);
  }

  const assignments = new Uint16Array(pointCount);
  const sums = new Float64Array(count * 3);
  const sizes = new Float64Array(count);
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    sums.fill(0);
    sizes.fill(0);
    let changed = false;
    for (let point = 0; point < pointCount; point += 1) {
      let best = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let center = 0; center < count; center += 1) {
        const distance = distanceSquared(points, point * 3, centers, center * 3);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = center;
        }
      }
      if (assignments[point] !== best) changed = true;
      assignments[point] = best;
      sizes[best] = (sizes[best] ?? 0) + 1;
      for (let channel = 0; channel < 3; channel += 1) {
        sums[best * 3 + channel] =
          (sums[best * 3 + channel] ?? 0) + (points[point * 3 + channel] ?? 0);
      }
    }
    for (let center = 0; center < count; center += 1) {
      const size = sizes[center] ?? 0;
      if (size === 0) continue;
      for (let channel = 0; channel < 3; channel += 1) {
        centers[center * 3 + channel] = (sums[center * 3 + channel] ?? 0) / size;
      }
    }
    if (!changed && iteration > 0) break;
  }

  const palette: PaletteColor[] = [];
  for (let center = 0; center < count; center += 1) {
    const size = sizes[center] ?? 0;
    if (size === 0) continue;
    palette.push({
      color: [
        Math.round(centers[center * 3] ?? 0),
        Math.round(centers[center * 3 + 1] ?? 0),
        Math.round(centers[center * 3 + 2] ?? 0),
      ],
      share: size / pointCount,
    });
  }
  return palette;
}

interface ColorBox {
  indices: Uint32Array;
}

function cutMedian(points: Float32Array, count: number): PaletteColor[] {
  const pointCount = points.length / 3;
  const boxes: ColorBox[] = [
    {
      indices: Uint32Array.from({ length: pointCount }, function indexPoint(_, index) {
        return index;
      }),
    },
  ];
  while (boxes.length < count) {
    let target = -1;
    let targetRange = 0;
    let targetChannel = 0;
    for (const [boxIndex, box] of boxes.entries()) {
      if (box.indices.length < 2) continue;
      const [channel, range] = findWidestChannel(points, box.indices);
      if (range > targetRange) {
        target = boxIndex;
        targetRange = range;
        targetChannel = channel;
      }
    }
    const box = boxes[target];
    if (!box) break;
    const sorted = box.indices.toSorted(function byChannel(first, second) {
      return (points[first * 3 + targetChannel] ?? 0) - (points[second * 3 + targetChannel] ?? 0);
    });
    const middle = findSplitIndex(points, sorted, targetChannel);
    boxes.splice(
      target,
      1,
      { indices: sorted.subarray(0, middle) },
      { indices: sorted.subarray(middle) },
    );
  }
  return boxes.map(function averageBox(box) {
    const sum = [0, 0, 0];
    for (const index of box.indices) {
      for (let channel = 0; channel < 3; channel += 1) {
        sum[channel] = (sum[channel] ?? 0) + (points[index * 3 + channel] ?? 0);
      }
    }
    const size = box.indices.length;
    return {
      color: [
        Math.round((sum[0] ?? 0) / size),
        Math.round((sum[1] ?? 0) / size),
        Math.round((sum[2] ?? 0) / size),
      ],
      share: size / pointCount,
    };
  });
}

/** The index nearest the median where the channel value changes, so equal colors stay together. */
function findSplitIndex(points: Float32Array, sorted: Uint32Array, channel: number) {
  const median = Math.floor(sorted.length / 2);
  for (let distance = 0; distance < sorted.length; distance += 1) {
    for (const index of [median - distance, median + distance]) {
      if (index <= 0 || index >= sorted.length) continue;
      const previous = points[(sorted[index - 1] ?? 0) * 3 + channel];
      const current = points[(sorted[index] ?? 0) * 3 + channel];
      if (previous !== current) return index;
    }
  }
  return median;
}

function findWidestChannel(points: Float32Array, indices: Uint32Array): [number, number] {
  const minimum = [255, 255, 255];
  const maximum = [0, 0, 0];
  for (const index of indices) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = points[index * 3 + channel] ?? 0;
      if (value < (minimum[channel] ?? 0)) minimum[channel] = value;
      if (value > (maximum[channel] ?? 0)) maximum[channel] = value;
    }
  }
  let widest = 0;
  let range = -1;
  for (let channel = 0; channel < 3; channel += 1) {
    const channelRange = (maximum[channel] ?? 0) - (minimum[channel] ?? 0);
    if (channelRange > range) {
      range = channelRange;
      widest = channel;
    }
  }
  return [widest, range];
}
