import type { SpriteSheetLayout } from "./pack-sprites";

import { getDrawingContext, type DrawingCanvas } from "../generators-shared/drawing-canvas";

/** Draws every sprite at its packed position, leaving the rest transparent. */
export function renderSpriteSheet(
  canvas: DrawingCanvas,
  layout: SpriteSheetLayout,
  images: readonly CanvasImageSource[],
) {
  const context = getDrawingContext(canvas);
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const sprite of layout.sprites) {
    const image = images[sprite.index];
    if (image) context.drawImage(image, sprite.x, sprite.y, sprite.width, sprite.height);
  }
}
