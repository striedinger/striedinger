import { applyImageEffect, type EffectValues, type ImageEffectId } from "./image-effect-catalog";
import { applyColorAdjustments, type ColorAdjustments, type PixelImage } from "./pixel-ops";

export type PixelStep =
  | { readonly adjustments: ColorAdjustments; readonly kind: "adjust" }
  | { readonly effect: ImageEffectId; readonly kind: "effect"; readonly values: EffectValues };

export interface PixelStepsRequest {
  readonly scale: number;
  readonly steps: readonly PixelStep[];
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
