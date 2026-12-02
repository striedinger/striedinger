import { applyImageEffect, type EffectValues, type ImageEffectId } from "./image-effect-catalog";
import { applyColorAdjustments, type ColorAdjustments, type PixelImage } from "./pixel-ops";

/** One serializable stage of a pixel pipeline, so the same edit runs in a worker or inline. */
export type PixelStep =
  | { adjustments: ColorAdjustments; kind: "adjust" }
  | { effect: ImageEffectId; kind: "effect"; values: EffectValues };

export interface PixelStepsRequest {
  /** The image's size relative to the full-resolution original. */
  scale: number;
  steps: readonly PixelStep[];
}

/** Runs pipeline steps in order, in place. */
export function applyPixelSteps<Image extends PixelImage>(
  image: Image,
  request: PixelStepsRequest,
) {
  for (const step of request.steps) {
    if (step.kind === "adjust") applyColorAdjustments(image, step.adjustments);
    else applyImageEffect(image, step.effect, step.values, request.scale);
  }
  return image;
}
