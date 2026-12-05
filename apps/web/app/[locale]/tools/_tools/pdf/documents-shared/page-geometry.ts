export type PageRotation = 0 | 90 | 180 | 270;

/** A rectangle in PDF user space, with its origin at the bottom left. */
export interface PdfBox {
  height: number;
  width: number;
  x: number;
  y: number;
}

/**
 * How a page appears: the visible box (its CropBox) in user space and the clockwise rotation
 * viewers apply, with the size the page shows at.
 */
export interface PageGeometry {
  box: PdfBox;
  displayHeight: number;
  displayWidth: number;
  rotation: PageRotation;
}

/** A PDF transformation matrix `[a b c d e f]`. */
export type PdfMatrix = readonly [number, number, number, number, number, number];

/** Reduces any multiple of 90 degrees, including negative ones, to 0, 90, 180, or 270. */
export function normalizeRotation(degrees: number): PageRotation {
  const quarterTurns = (((Math.round(degrees / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  return ([0, 90, 180, 270] as const)[quarterTurns];
}

export function createPageGeometry(box: PdfBox, rotationDegrees: number): PageGeometry {
  const rotation = normalizeRotation(rotationDegrees);
  const isQuarterTurned = rotation === 90 || rotation === 270;
  return {
    box,
    displayHeight: isQuarterTurned ? box.width : box.height,
    displayWidth: isQuarterTurned ? box.height : box.width,
    rotation,
  };
}

/**
 * The matrix that maps display space (the page as viewers show it, origin at the bottom left,
 * y up, in points) to the page's user space, so content drawn in display space reads upright
 * on rotated pages.
 */
export function getDisplayToPdfMatrix({ box, rotation }: PageGeometry): PdfMatrix {
  const left = box.x;
  const bottom = box.y;
  const right = box.x + box.width;
  const top = box.y + box.height;
  switch (rotation) {
    case 0:
      return [1, 0, 0, 1, left, bottom];
    case 90:
      return [0, 1, -1, 0, right, bottom];
    case 180:
      return [-1, 0, 0, -1, right, top];
    case 270:
      return [0, -1, 1, 0, left, top];
  }
}

export function applyMatrix(matrix: PdfMatrix, x: number, y: number) {
  const [a, b, c, d, e, f] = matrix;
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

/**
 * Converts a rectangle measured from the top left of the page as displayed (the way the screen
 * draws it) to a user-space rectangle `[left, bottom, right, top]`, such as an annotation Rect.
 */
export function viewRectToPdfRect(
  geometry: PageGeometry,
  rect: { height: number; left: number; top: number; width: number },
): [number, number, number, number] {
  const matrix = getDisplayToPdfMatrix(geometry);
  const bottomInDisplay = geometry.displayHeight - rect.top - rect.height;
  const first = applyMatrix(matrix, rect.left, bottomInDisplay);
  const second = applyMatrix(matrix, rect.left + rect.width, bottomInDisplay + rect.height);
  return [
    Math.min(first.x, second.x),
    Math.min(first.y, second.y),
    Math.max(first.x, second.x),
    Math.max(first.y, second.y),
  ];
}
