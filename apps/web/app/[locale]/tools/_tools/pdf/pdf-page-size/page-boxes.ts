import type { PageRotation, PdfBox } from "../documents-shared/page-geometry";

export interface DisplayMargins {
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

export interface UserMargins {
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

export function toUserMargins(margins: DisplayMargins, rotation: PageRotation): UserMargins {
  switch (rotation) {
    case 0:
      return margins;
    case 90:
      return { bottom: margins.left, left: margins.top, right: margins.bottom, top: margins.right };
    case 180:
      return { bottom: margins.top, left: margins.right, right: margins.left, top: margins.bottom };
    case 270:
      return { bottom: margins.right, left: margins.bottom, right: margins.top, top: margins.left };
    default:
      throw new RangeError("Unexpected rotation");
  }
}

export function mirrorMargins(margins: DisplayMargins): DisplayMargins {
  return { ...margins, left: margins.right, right: margins.left };
}

export function shrinkBox(box: PdfBox, margins: UserMargins): PdfBox | undefined {
  const width = box.width - margins.left - margins.right;
  const height = box.height - margins.top - margins.bottom;
  if (width < 1 || height < 1) return undefined;
  return { height, width, x: box.x + margins.left, y: box.y + margins.bottom };
}

export function growBox(box: PdfBox, margins: UserMargins): PdfBox {
  return {
    height: box.height + margins.top + margins.bottom,
    width: box.width + margins.left + margins.right,
    x: box.x - margins.left,
    y: box.y - margins.bottom,
  };
}

export function getResizeTransform(
  box: PdfBox,
  rotation: PageRotation,
  target: { readonly height: number; readonly width: number },
  scaling: "fit" | "fill",
  matchOrientation: boolean,
) {
  const isQuarterTurned = rotation === 90 || rotation === 270;
  const displayWidth = isQuarterTurned ? box.height : box.width;
  const displayHeight = isQuarterTurned ? box.width : box.height;
  const targetIsLandscape = target.width > target.height;
  const pageIsLandscape = displayWidth > displayHeight;
  const oriented =
    matchOrientation && targetIsLandscape !== pageIsLandscape
      ? { height: target.width, width: target.height }
      : target;
  const userWidth = isQuarterTurned ? oriented.height : oriented.width;
  const userHeight = isQuarterTurned ? oriented.width : oriented.height;
  const scaleX = userWidth / box.width;
  const scaleY = userHeight / box.height;
  const scale = scaling === "fit" ? Math.min(scaleX, scaleY) : Math.max(scaleX, scaleY);
  return {
    height: userHeight,
    scale,
    translateX: (userWidth - box.width * scale) / 2 - box.x * scale,
    translateY: (userHeight - box.height * scale) / 2 - box.y * scale,
    width: userWidth,
  };
}

export function findContentBounds(
  pixels: Readonly<Uint8ClampedArray>,
  width: number,
  height: number,
  threshold = 24,
):
  | { readonly bottom: number; readonly left: number; readonly right: number; readonly top: number }
  | undefined {
  let top = height;
  let bottom = -1;
  let left = width;
  let right = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const darkness =
        255 - Math.min(pixels[offset] ?? 255, pixels[offset + 1] ?? 255, pixels[offset + 2] ?? 255);
      if (darkness < threshold) continue;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  if (bottom < 0) return undefined;
  return { bottom: bottom + 1, left, right: right + 1, top };
}
