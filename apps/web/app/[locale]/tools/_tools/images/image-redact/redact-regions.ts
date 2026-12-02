import type { PixelStep } from "../editing-kit/pixel-steps";

import { intersectWithBounds, type Point, type Rect, type Size } from "../editing-kit/geometry";

export type RedactStyle = "blur" | "pixelate" | "fill";

export interface RedactSettings {
  /** From 1 to 100. */
  blurStrength: number;
  /** The block size as a percentage of the image's shorter side. */
  blockSize: number;
  fillColor: string;
  style: RedactStyle;
}

/** A redacted area in the image's full-resolution pixels. */
export type RedactShape =
  | { kind: "rect"; rect: Rect }
  | { kind: "brush"; points: readonly Point[]; size: number };

export interface RedactRegion {
  id: string;
  settings: RedactSettings;
  shape: RedactShape;
}

export const defaultRedactSettings: RedactSettings = {
  blurStrength: 60,
  blockSize: 2.5,
  fillColor: "#000000",
  style: "pixelate",
};

/** The blur radius in full-resolution pixels, strong enough to hide text at 100. */
function getBlurRadius(settings: RedactSettings, image: Size) {
  return Math.max(2, (settings.blurStrength / 100) * Math.min(image.width, image.height) * 0.05);
}

function getBlockSize(settings: RedactSettings, image: Size) {
  return Math.max(2, (settings.blockSize / 100) * Math.min(image.width, image.height));
}

/** The rectangle a shape covers, including half of a brush's width. */
export function getShapeBounds(shape: RedactShape): Rect {
  if (shape.kind === "rect") return shape.rect;
  const xs = shape.points.map(function readX(point) {
    return point.x;
  });
  const ys = shape.points.map(function readY(point) {
    return point.y;
  });
  const radius = shape.size / 2;
  const left = Math.min(...xs) - radius;
  const top = Math.min(...ys) - radius;
  return {
    x: left,
    y: top,
    width: Math.max(...xs) + radius - left,
    height: Math.max(...ys) + radius - top,
  };
}

/**
 * The whole-pixel area to read and rewrite for a region at a scale: its bounds plus room for
 * the blur to sample around them, clipped to the canvas.
 */
export function getProcessingArea(
  region: RedactRegion,
  image: Size,
  scale: number,
  canvas: Size,
): Rect {
  const bounds = getShapeBounds(region.shape);
  const margin = region.settings.style === "blur" ? getBlurRadius(region.settings, image) * 2 : 0;
  const left = Math.floor((bounds.x - margin) * scale);
  const top = Math.floor((bounds.y - margin) * scale);
  const right = Math.ceil((bounds.x + bounds.width + margin) * scale);
  const bottom = Math.ceil((bounds.y + bounds.height + margin) * scale);
  return intersectWithBounds(
    { x: left, y: top, width: right - left, height: bottom - top },
    canvas,
  );
}

/** The pixel step that obscures a region's area, or `null` for a solid fill. */
export function getRedactStep(settings: RedactSettings, image: Size): PixelStep | null {
  if (settings.style === "blur") {
    return { kind: "effect", effect: "blur", values: { radius: getBlurRadius(settings, image) } };
  }
  if (settings.style === "pixelate") {
    return {
      kind: "effect",
      effect: "pixelate",
      values: { pixelSize: getBlockSize(settings, image) },
    };
  }
  return null;
}

/** Whether a drawn shape is big enough to keep rather than a stray tap. */
export function isUsableShape(shape: RedactShape, image: Size) {
  const minimum = Math.min(image.width, image.height) * 0.005;
  if (shape.kind === "brush") return shape.points.length > 0;
  return shape.rect.width >= minimum && shape.rect.height >= minimum;
}
