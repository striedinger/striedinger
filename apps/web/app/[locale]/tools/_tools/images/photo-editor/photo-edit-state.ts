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
  /** In the rotated image's full-resolution pixels; `null` keeps the whole frame. */
  crop: Rect | null;
  flipX: boolean;
  flipY: boolean;
  /** Clockwise quarter turns, from 0 to 3. */
  quarterTurns: number;
  /** Degrees, from -45 to 45. */
  straighten: number;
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
  adjustments: ColorAdjustments;
  filter: PhotoFilterId | null;
  /** From 0 to 100. */
  filterIntensity: number;
  /** From 0 to 100. */
  sharpness: number;
  /** From 0 to 100. */
  vignette: number;
}

export interface Stroke {
  color: string;
  id: string;
  /** From 0 to 1 across and down the edited photo. */
  points: readonly Point[];
  /** The line width as a percentage of the photo's width. */
  width: number;
}

export interface Annotations {
  strokes: readonly Stroke[];
  texts: readonly TextLayer[];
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

/** The width ÷ height of a crop preset, or `null` for a free crop. */
export function getCropAspect(aspect: CropAspectId, frame: Size) {
  if (aspect === "free") return null;
  if (aspect === "original") return frame.width / frame.height;
  const [width = 1, height = 1] = aspect.split(":").map(Number);
  return width / height;
}

/** The frame a crop is drawn in: the photo after its quarter turns. */
export function getFrameSize(source: Size, geometry: Pick<PhotoGeometry, "quarterTurns">) {
  return rotateSizeByQuarterTurns(source, geometry.quarterTurns);
}

/** The area of the frame that ends up in the photo. */
export function getCropRect(source: Size, geometry: PhotoGeometry): Rect {
  const frame = getFrameSize(source, geometry);
  return geometry.crop ?? { x: 0, y: 0, width: frame.width, height: frame.height };
}

/** Starts a crop at the largest centered area with a preset's shape. */
export function createCropForAspect(source: Size, geometry: PhotoGeometry, aspect: CropAspectId) {
  const frame = getFrameSize(source, geometry);
  const ratio = getCropAspect(aspect, frame);
  return ratio === null ? null : largestRectWithAspect(frame, ratio);
}

/** Turns the photo a quarter turn either way; the crop starts over in the new frame. */
export function rotateQuarter(geometry: PhotoGeometry, direction: 1 | -1): PhotoGeometry {
  return { ...geometry, crop: null, quarterTurns: (geometry.quarterTurns + direction + 4) % 4 };
}

/** Mirrors the photo, mirroring the crop with it so the same subject stays framed. */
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

/** The pixel pipeline for a look: adjustments, then the filter, sharpening, and vignette. */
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
