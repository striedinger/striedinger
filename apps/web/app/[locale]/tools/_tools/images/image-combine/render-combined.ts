import type { CombineLayout } from "./combine-layout";

import {
  createDrawingCanvas,
  drawImageHighQuality,
  getDrawingContext,
} from "../batch-shared/drawing-canvas";

/**
 * Draws the images at their places in the layout over the background, or over transparency
 * when `background` is `null`. `highQuality` downscales in steps for the final export.
 */
export function renderCombined(
  images: readonly ImageBitmap[],
  layout: CombineLayout,
  background: string | null,
  highQuality: boolean,
) {
  const canvas = createDrawingCanvas(layout.width, layout.height);
  const context = getDrawingContext(canvas);
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, layout.width, layout.height);
  }
  for (const [index, placement] of layout.placements.entries()) {
    const image = images[index];
    if (!image) continue;
    if (highQuality) {
      drawImageHighQuality(
        context,
        image,
        { x: 0, y: 0, width: image.width, height: image.height },
        placement,
      );
    } else {
      context.drawImage(image, placement.x, placement.y, placement.width, placement.height);
    }
  }
  return canvas;
}
