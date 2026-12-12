export type PageRotation = 0 | 90 | 180 | 270;

export interface PdfBox {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export interface PageGeometry {
  readonly box: PdfBox;
  readonly displayHeight: number;
  readonly displayWidth: number;
  readonly rotation: PageRotation;
}

export type PdfMatrix = readonly [number, number, number, number, number, number];

export function normalizeRotation(degrees: number): PageRotation {
  const quarterTurns = ((Math.round(degrees / 90) % 4) + 4) % 4;
  return ([0, 90, 180, 270] as const)[quarterTurns] ?? 0;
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
    default:
      throw new RangeError("Unexpected rotation");
  }
}

export function applyMatrix(matrix: PdfMatrix, x: number, y: number) {
  const [a, b, c, d, e, f] = matrix;
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

export function viewRectToPdfRect(
  geometry: PageGeometry,
  rect: {
    readonly height: number;
    readonly left: number;
    readonly top: number;
    readonly width: number;
  },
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
