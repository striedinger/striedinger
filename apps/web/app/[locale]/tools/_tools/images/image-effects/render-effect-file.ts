import type { EffectValues, ImageEffectId } from "../editing-kit/image-effect-catalog";

import { createCanvas, getContext2d, loadSourceImage } from "../editing-kit/canvas";
import { pixelStepsClient } from "../editing-kit/pixel-steps-client";

/** Applies an effect to an image file at full resolution, off the main thread. */
export async function renderEffectFile(file: File, effect: ImageEffectId, values: EffectValues) {
  const bitmap = await loadSourceImage(file);
  const canvas = createCanvas(bitmap.width, bitmap.height);
  const context = getContext2d(canvas);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const result = await pixelStepsClient.process(pixels, {
    steps: [{ kind: "effect", effect, values }],
    scale: 1,
  });
  context.putImageData(result, 0, 0);
  return canvas;
}
