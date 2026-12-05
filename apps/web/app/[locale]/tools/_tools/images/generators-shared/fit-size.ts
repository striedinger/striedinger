export interface PlacedRect {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** Scales a size down, never up, so it fits inside a bounding box and keeps its proportions. */
export function fitWithin(width: number, height: number, maxWidth: number, maxHeight: number) {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Centers a source inside a box, scaled to fit (`contain`) or to fill and crop (`cover`). */
export function placeInBox(
  sourceWidth: number,
  sourceHeight: number,
  boxWidth: number,
  boxHeight: number,
  mode: "contain" | "cover",
): PlacedRect {
  const scaleX = boxWidth / sourceWidth;
  const scaleY = boxHeight / sourceHeight;
  const scale = mode === "contain" ? Math.min(scaleX, scaleY) : Math.max(scaleX, scaleY);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return { x: (boxWidth - width) / 2, y: (boxHeight - height) / 2, width, height };
}
