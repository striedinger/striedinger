import { applyImageEffect, type EffectValues, type ImageEffectId } from "./image-effect-catalog";
import { applyColorAdjustments, type ColorAdjustments, type PixelImage } from "./pixel-ops";

export type PixelStep =
  | { adjustments: ColorAdjustments; kind: "adjust" }
  | { effect: ImageEffectId; kind: "effect"; values: EffectValues };

export interface PixelStepsRequest {
  scale: number;
  steps: readonly PixelStep[];
}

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
