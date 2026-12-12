import type { ImageEffectId } from "../editing-kit/image-effect-catalog";
import type { PixelStep } from "../editing-kit/pixel-steps";
import type { TextLayer } from "../editing-kit/text-layers";

import {
  largestRectWithAspect,
  rotateSizeByQuarterTurns,
  type Point,
  type Rect,
  type Size,
} from "../editing-kit/geometry";
import { neutralColorAdjustments, type ColorAdjustments } from "../editing-kit/pixel-ops";

export interface PhotoGeometry {
  readonly crop: Rect | null;
  readonly flipX: boolean;
  readonly flipY: boolean;
  readonly quarterTurns: number;
  readonly straighten: number;
}

export const photoFilterIds = [
  "noir",
  "warm",
  "cool",
  "matte",
  "fade",
  "vivid",
  "grayscale",
  "sepia",
] as const satisfies readonly ImageEffectId[];

type PhotoFilterId = (typeof photoFilterIds)[number];

export interface PhotoLook {
  readonly adjustments: ColorAdjustments;
  readonly filter: PhotoFilterId | null;
  readonly filterIntensity: number;
  readonly sharpness: number;
  readonly vignette: number;
}

export interface Stroke {
  readonly color: string;
  readonly id: string;
  readonly points: readonly Point[];
  readonly width: number;
}

export interface Annotations {
  readonly strokes: readonly Stroke[];
  readonly texts: readonly TextLayer[];
}

export const initialGeometry: PhotoGeometry = {
  crop: null,
  flipX: false,
  flipY: false,
  quarterTurns: 0,
  straighten: 0,
};

export const initialLook: PhotoLook = {
  adjustments: neutralColorAdjustments,
  filter: null,
  filterIntensity: 100,
  sharpness: 0,
  vignette: 0,
};

export const emptyAnnotations: Annotations = { strokes: [], texts: [] };

export const cropAspectIds = ["free", "original", "1:1", "4:5", "3:2", "16:9", "9:16"] as const;

export type CropAspectId = (typeof cropAspectIds)[number];

export function getCropAspect(aspect: CropAspectId, frame: Size) {
  if (aspect === "free") return null;
  if (aspect === "original") return frame.width / frame.height;
  const [width = 1, height = 1] = aspect.split(":").map(Number);
  return width / height;
}

export function getFrameSize(source: Size, geometry: Pick<PhotoGeometry, "quarterTurns">) {
  return rotateSizeByQuarterTurns(source, geometry.quarterTurns);
}

export function getCropRect(source: Size, geometry: PhotoGeometry): Rect {
  const frame = getFrameSize(source, geometry);
  return geometry.crop ?? { x: 0, y: 0, width: frame.width, height: frame.height };
}

export function createCropForAspect(source: Size, geometry: PhotoGeometry, aspect: CropAspectId) {
  const frame = getFrameSize(source, geometry);
  const ratio = getCropAspect(aspect, frame);
  return ratio === null ? null : largestRectWithAspect(frame, ratio);
}

export function rotateQuarter(geometry: PhotoGeometry, direction: 1 | -1): PhotoGeometry {
  return { ...geometry, crop: null, quarterTurns: (geometry.quarterTurns + direction + 4) % 4 };
}

export function flipPhoto(source: Size, geometry: PhotoGeometry, axis: "x" | "y"): PhotoGeometry {
  const frame = getFrameSize(source, geometry);
  const { crop } = geometry;
  if (axis === "x") {
    return {
      ...geometry,
      flipX: !geometry.flipX,
      crop: crop ? { ...crop, x: frame.width - crop.x - crop.width } : null,
    };
  }
  return {
    ...geometry,
    flipY: !geometry.flipY,
    crop: crop ? { ...crop, y: frame.height - crop.y - crop.height } : null,
  };
}

function hasAdjustments(adjustments: ColorAdjustments) {
  return Object.values(adjustments).some(function isChanged(value) {
    return value !== 0;
  });
}

export function buildLookSteps(look: PhotoLook): PixelStep[] {
  const steps: PixelStep[] = [];
  if (hasAdjustments(look.adjustments)) {
    steps.push({ kind: "adjust", adjustments: look.adjustments });
  }
  if (look.filter && look.filterIntensity > 0) {
    steps.push({
      kind: "effect",
      effect: look.filter,
      values: { intensity: look.filterIntensity },
    });
  }
  if (look.sharpness > 0) {
    steps.push({ kind: "effect", effect: "sharpen", values: { amount: look.sharpness * 2 } });
  }
  if (look.vignette > 0) {
    steps.push({ kind: "effect", effect: "vignette", values: { amount: look.vignette } });
  }
  return steps;
}
