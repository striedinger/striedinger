import type { PixelStep } from "../editing-kit/pixel-steps";

import { intersectWithBounds, type Point, type Rect, type Size } from "../editing-kit/geometry";

export type RedactStyle = "blur" | "pixelate" | "fill";

export interface RedactSettings {
  readonly blurStrength: number;
  readonly blockSize: number;
  readonly fillColor: string;
  readonly style: RedactStyle;
}

export type RedactShape =
  | { readonly kind: "rect"; readonly rect: Rect }
  | { readonly kind: "brush"; readonly points: readonly Point[]; readonly size: number };

export interface RedactRegion {
  readonly id: string;
  readonly settings: RedactSettings;
  readonly shape: RedactShape;
}

export const defaultRedactSettings: RedactSettings = {
  blurStrength: 60,
  blockSize: 2.5,
  fillColor: "#000000",
  style: "pixelate",
};

function getBlurRadius(settings: RedactSettings, image: Size) {
  return Math.max(2, (settings.blurStrength / 100) * Math.min(image.width, image.height) * 0.05);
}

function getBlockSize(settings: RedactSettings, image: Size) {
  return Math.max(2, (settings.blockSize / 100) * Math.min(image.width, image.height));
}

function getShapeBounds(shape: RedactShape): Rect {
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

export function isUsableShape(shape: RedactShape, image: Size) {
  const minimum = Math.min(image.width, image.height) * 0.005;
  if (shape.kind === "brush") return shape.points.length > 0;
  return shape.rect.width >= minimum && shape.rect.height >= minimum;
}
