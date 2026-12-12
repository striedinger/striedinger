import type { ReadonlyValue } from "../../../../../../lib/values";
import type { SpriteSheetLayout } from "./pack-sprites";

import { getDrawingContext, type DrawingCanvas } from "../generators-shared/drawing-canvas";

export function renderSpriteSheet<
  CanvasType extends DrawingCanvas,
  ImageType extends CanvasImageSource,
>(
  canvas: ReadonlyValue<CanvasType>,
  layout: SpriteSheetLayout,
  images: readonly ReadonlyValue<ImageType>[],
) {
  const context = getDrawingContext(canvas);
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const sprite of layout.sprites) {
    const image = images[sprite.index];
    if (image) context.drawImage(image, sprite.x, sprite.y, sprite.width, sprite.height);
  }
}
