import type { PdfMatrix } from "../documents-shared/page-geometry";

import { applyMatrix } from "../documents-shared/page-geometry";

/**
 * The matrix that places an annotation's appearance stream on the page, as PDF viewers do: the
 * appearance's bounding box, transformed by its own matrix, is stretched to fill the
 * annotation's rectangle (ISO 32000-1, section 12.5.5).
 */
export function getAppearanceTransform(
  boundingBox: readonly [number, number, number, number],
  appearanceMatrix: PdfMatrix,
  rect: readonly [number, number, number, number],
): PdfMatrix | undefined {
  const [left, bottom, right, top] = boundingBox;
  const corners = [
    applyMatrix(appearanceMatrix, left, bottom),
    applyMatrix(appearanceMatrix, right, bottom),
    applyMatrix(appearanceMatrix, right, top),
    applyMatrix(appearanceMatrix, left, top),
  ];
  const xs = corners.map(function getX(corner) {
    return corner.x;
  });
  const ys = corners.map(function getY(corner) {
    return corner.y;
  });
  const boxLeft = Math.min(...xs);
  const boxBottom = Math.min(...ys);
  const boxWidth = Math.max(...xs) - boxLeft;
  const boxHeight = Math.max(...ys) - boxBottom;
  const rectLeft = Math.min(rect[0], rect[2]);
  const rectBottom = Math.min(rect[1], rect[3]);
  const rectWidth = Math.abs(rect[2] - rect[0]);
  const rectHeight = Math.abs(rect[3] - rect[1]);
  if (boxWidth <= 0 || boxHeight <= 0 || rectWidth <= 0 || rectHeight <= 0) return undefined;
  const scaleX = rectWidth / boxWidth;
  const scaleY = rectHeight / boxHeight;
  return [scaleX, 0, 0, scaleY, rectLeft - scaleX * boxLeft, rectBottom - scaleY * boxBottom];
}
