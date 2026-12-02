import type { Rect } from "../editing-kit/geometry";

import {
  blurPlane,
  getLuminance,
  parseHexColor,
  smoothstep,
  type PixelImage,
  type Rgb,
} from "../editing-kit/pixel-ops";

export type BackgroundMode = "plain" | "color" | "ink" | "chroma";

export type InkColor = "original" | "black" | "blue";

export interface RemoveBackgroundSettings {
  /** `null` detects the background from the image's edges. */
  backgroundColor: string | null;
  chromaColor: string;
  inkColor: InkColor;
  /** Luminance from 0 to 255 below which a pixel counts as ink. */
  inkThreshold: number;
  mode: BackgroundMode;
  /** From 0 to 100: how soft the cut edges are. */
  softness: number;
  /** From 0 to 100: how much green or blue reflected on the subject to remove. */
  spill: number;
  /** From 0 to 100: how different a color may be and still count as background. */
  tolerance: number;
}

export const chromaPresets = { green: "#00b140", blue: "#0047bb" } as const;

const inkColors: Readonly<Record<Exclude<InkColor, "original">, string>> = {
  black: "#111111",
  blue: "#1a3f9c",
};

export const defaultRemoveBackgroundSettings: RemoveBackgroundSettings = {
  backgroundColor: null,
  chromaColor: chromaPresets.green,
  inkColor: "original",
  inkThreshold: 170,
  mode: "plain",
  softness: 20,
  spill: 60,
  tolerance: 18,
};

const maxColorDistance = Math.sqrt(3 * 255 * 255);

/** How far apart two colors are, from 0 for identical to 100 for black and white. */
export function getColorDistance(red: number, green: number, blue: number, color: Rgb) {
  return (
    (Math.hypot(red - color.red, green - color.green, blue - color.blue) / maxColorDistance) * 100
  );
}

function median(values: number[]) {
  values.sort(function compareNumbers(left, right) {
    return left - right;
  });
  return values[Math.floor(values.length / 2)] ?? 0;
}

/** The typical color along an image's edges, which is its background on plain backdrops. */
export function estimateEdgeColor(image: PixelImage): Rgb {
  const { width, height, data } = image;
  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  function sample(x: number, y: number) {
    const index = (y * width + x) * 4;
    reds.push(data[index] ?? 0);
    greens.push(data[index + 1] ?? 0);
    blues.push(data[index + 2] ?? 0);
  }
  const stepX = Math.max(1, Math.floor(width / 200));
  const stepY = Math.max(1, Math.floor(height / 200));
  for (let x = 0; x < width; x += stepX) {
    sample(x, 0);
    sample(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    sample(0, y);
    sample(width - 1, y);
  }
  return { red: median(reds), green: median(greens), blue: median(blues) };
}

/** Marks background pixels connected to the edges whose color is within the tolerance. */
function floodFillFromEdges(image: PixelImage, color: Rgb, tolerance: number) {
  const { width, height, data } = image;
  const background = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  function visit(pixel: number) {
    if (background[pixel] === 1) return;
    const index = pixel * 4;
    if (
      (data[index + 3] ?? 0) > 0 &&
      getColorDistance(data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0, color) >
        tolerance
    ) {
      return;
    }
    background[pixel] = 1;
    queue[tail] = pixel;
    tail += 1;
  }
  for (let x = 0; x < width; x += 1) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (head < tail) {
    const pixel = queue[head] ?? 0;
    head += 1;
    const x = pixel % width;
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel < width * (height - 1)) visit(pixel + width);
  }
  return background;
}

function featherMask(mask: Float32Array, width: number, height: number, radius: number) {
  if (radius < 0.5) return mask;
  blurPlane(mask, width, height, radius);
  for (let pixel = 0; pixel < mask.length; pixel += 1) {
    mask[pixel] = Math.min(1, Math.max(0, ((mask[pixel] ?? 0) - 0.5) * 2));
  }
  return mask;
}

function applyMask(image: PixelImage, mask: Float32Array) {
  const { data } = image;
  for (let pixel = 0; pixel < mask.length; pixel += 1) {
    const index = pixel * 4 + 3;
    data[index] = (data[index] ?? 0) * (mask[pixel] ?? 0);
  }
}

function removePlainBackground(
  image: PixelImage,
  settings: RemoveBackgroundSettings,
  scale: number,
) {
  const color = settings.backgroundColor
    ? parseHexColor(settings.backgroundColor)
    : estimateEdgeColor(image);
  const background = floodFillFromEdges(image, color, settings.tolerance);
  const mask = new Float32Array(background.length);
  for (let pixel = 0; pixel < mask.length; pixel += 1)
    mask[pixel] = background[pixel] === 1 ? 0 : 1;
  applyMask(image, featherMask(mask, image.width, image.height, (settings.softness / 10) * scale));
}

function removeMatchingColor(image: PixelImage, settings: RemoveBackgroundSettings) {
  const color = parseHexColor(settings.backgroundColor ?? "#ffffff");
  const { data } = image;
  const softRange = 0.5 + (settings.softness / 100) * 30;
  for (let index = 0; index < data.length; index += 4) {
    const distance = getColorDistance(
      data[index] ?? 0,
      data[index + 1] ?? 0,
      data[index + 2] ?? 0,
      color,
    );
    data[index + 3] =
      (data[index + 3] ?? 0) *
      smoothstep(settings.tolerance, settings.tolerance + softRange, distance);
  }
}

function extractInk(image: PixelImage, settings: RemoveBackgroundSettings) {
  const { data } = image;
  const softRange = 1 + (settings.softness / 100) * 50;
  const ink = settings.inkColor === "original" ? null : parseHexColor(inkColors[settings.inkColor]);
  for (let index = 0; index < data.length; index += 4) {
    const luminance = getLuminance(data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0);
    const alpha =
      1 -
      smoothstep(settings.inkThreshold - softRange, settings.inkThreshold + softRange, luminance);
    data[index + 3] = (data[index + 3] ?? 0) * alpha;
    if (ink) {
      data[index] = ink.red;
      data[index + 1] = ink.green;
      data[index + 2] = ink.blue;
    }
  }
}

function toChroma(red: number, green: number, blue: number) {
  return {
    blueDifference: -0.168_736 * red - 0.331_264 * green + 0.5 * blue,
    redDifference: 0.5 * red - 0.418_688 * green - 0.081_312 * blue,
  };
}

function removeChromaKey(image: PixelImage, settings: RemoveBackgroundSettings) {
  const key = parseHexColor(settings.chromaColor);
  const keyChroma = toChroma(key.red, key.green, key.blue);
  const channels = [key.red, key.green, key.blue];
  const keyChannel = channels.indexOf(Math.max(...channels));
  const softRange = 1 + (settings.softness / 100) * 40;
  const spill = settings.spill / 100;
  const { data } = image;
  for (let index = 0; index < data.length; index += 4) {
    const red = data[index] ?? 0;
    const green = data[index + 1] ?? 0;
    const blue = data[index + 2] ?? 0;
    const chroma = toChroma(red, green, blue);
    const distance =
      Math.hypot(
        chroma.blueDifference - keyChroma.blueDifference,
        chroma.redDifference - keyChroma.redDifference,
      ) / 2.55;
    const alpha = smoothstep(settings.tolerance, settings.tolerance + softRange, distance);
    data[index + 3] = (data[index + 3] ?? 0) * alpha;
    if (spill > 0 && alpha > 0) {
      const values = [red, green, blue];
      const others = values.filter(function isOtherChannel(_value, channel) {
        return channel !== keyChannel;
      });
      const limit = Math.max(...others);
      const current = values[keyChannel] ?? 0;
      if (current > limit) data[index + keyChannel] = current - (current - limit) * spill;
    }
  }
}

/** Makes an image's background transparent in place, by the chosen method. */
export function removeBackground<Image extends PixelImage>(
  image: Image,
  settings: RemoveBackgroundSettings,
  scale = 1,
) {
  switch (settings.mode) {
    case "plain":
      removePlainBackground(image, settings, scale);
      break;
    case "color":
      removeMatchingColor(image, settings);
      break;
    case "ink":
      extractInk(image, settings);
      break;
    case "chroma":
      removeChromaKey(image, settings);
      break;
  }
  return image;
}

/** The smallest rectangle holding every visible pixel, or `null` when none are. */
export function findVisibleBounds(image: PixelImage, minimumAlpha = 8): Rect | null {
  const { width, height, data } = image;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) < minimumAlpha) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

export interface RemoveBackgroundRequest {
  /** The image's size relative to full resolution. */
  scale: number;
  settings: RemoveBackgroundSettings;
}

/** The worker entry point: removes the background of an image in place and returns it. */
export function applyRemoveBackgroundRequest<Image extends PixelImage>(
  image: Image,
  request: RemoveBackgroundRequest,
) {
  return removeBackground(image, request.settings, request.scale);
}
