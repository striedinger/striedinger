import type { Size } from "../editing-kit/geometry";
import type { RemoveBackgroundSettings } from "./background-removal";

import { createCanvas, getContext2d } from "../editing-kit/canvas";
import { findVisibleBounds } from "./background-removal";
import { removeBackgroundClient } from "./remove-background-client";

/**
 * Removes the background off the main thread and optionally trims the transparent edges.
 * `image` may be a downscaled copy of `source`; `scale` is its size relative to full resolution.
 * Aborting `signal` skips the work if the worker has not started it yet.
 */
export async function renderBackgroundRemoval(
  image: CanvasImageSource,
  source: Size,
  settings: RemoveBackgroundSettings,
  scale: number,
  trim: boolean,
  signal?: AbortSignal,
) {
  const canvas = createCanvas(source.width * scale, source.height * scale);
  const context = getContext2d(canvas);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const result = await removeBackgroundClient.process(pixels, { settings, scale }, signal);
  const bounds = trim ? findVisibleBounds(result) : null;
  if (!bounds) {
    context.putImageData(result, 0, 0);
    return canvas;
  }
  const trimmed = createCanvas(bounds.width, bounds.height);
  getContext2d(trimmed).putImageData(result, -bounds.x, -bounds.y);
  return trimmed;
}
