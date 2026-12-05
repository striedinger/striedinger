import type { GifFrameInput } from "./gif-maker-worker";
import type { GifSettings } from "./gif-settings";

import { createDrawingCanvas, getDrawingContext } from "../generators-shared/drawing-canvas";
import { placeInBox } from "../generators-shared/fit-size";
import { framesPerSecondToDelay, toGifDelay } from "./gif-timing";

export interface GifSourceFrame {
  bitmap: ImageBitmap;
  /** Overrides the GIF's delay for this frame, in milliseconds. */
  delay?: number | undefined;
}

/** Draws every frame at the output size with the chosen fit and background, ready to encode. */
export async function prepareGifFrames(frames: readonly GifSourceFrame[], settings: GifSettings) {
  const width = Math.round(settings.width);
  const height = Math.round(settings.height);
  const canvas = createDrawingCanvas(width, height);
  const context = getDrawingContext(canvas, { willReadFrequently: true });
  const defaultDelay =
    settings.timing === "fps" ? framesPerSecondToDelay(settings.fps) : toGifDelay(settings.delay);
  const prepared: GifFrameInput[] = [];
  for (const frame of frames) {
    context.clearRect(0, 0, width, height);
    if (!settings.transparent) {
      context.fillStyle = settings.background;
      context.fillRect(0, 0, width, height);
    }
    const { bitmap } = frame;
    const rect =
      settings.fit === "stretch"
        ? { x: 0, y: 0, width, height }
        : placeInBox(bitmap.width, bitmap.height, width, height, settings.fit);
    context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height);
    prepared.push({
      delay: frame.delay === undefined ? defaultDelay : toGifDelay(frame.delay),
      pixels: context.getImageData(0, 0, width, height).data,
    });
    // oxlint-disable-next-line no-await-in-loop -- Yielding between frames keeps the page responsive.
    await new Promise(function yieldToBrowser(resolve) {
      setTimeout(resolve, 0);
    });
  }
  return prepared;
}
