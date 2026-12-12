import type { GifFrameInput } from "./gif-maker-worker";
import type { GifSettings } from "./gif-settings";

import { processBatch } from "../../../../../../lib/batch";
import { createDrawingCanvas, getDrawingContext } from "../generators-shared/drawing-canvas";
import { placeInBox } from "../generators-shared/fit-size";
import { framesPerSecondToDelay, toGifDelay } from "./gif-timing";

export interface GifSourceFrame {
  readonly bitmap: ImageBitmap;
  readonly delay?: number | undefined;
}

export async function prepareGifFrames(frames: readonly GifSourceFrame[], settings: GifSettings) {
  const width = Math.round(settings.width);
  const height = Math.round(settings.height);
  const canvas = createDrawingCanvas(width, height);
  const context = getDrawingContext(canvas, { willReadFrequently: true });
  const defaultDelay =
    settings.timing === "fps" ? framesPerSecondToDelay(settings.fps) : toGifDelay(settings.delay);
  const prepared: GifFrameInput[] = [];
  for await (const frame of processBatch(frames)) {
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

    await new Promise(function yieldToBrowser(resolve) {
      setTimeout(resolve, 0);
    });
  }
  return prepared;
}
