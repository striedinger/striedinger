import type { PageRotation } from "../documents-shared/page-geometry";

export const pagesPerSheetOptions = [2, 4, 6, 9, 16] as const;

export type PagesPerSheet = (typeof pagesPerSheetOptions)[number];

/** Z runs across each row, then down; N runs down each column, then across. */
export type ReadingOrder = "z" | "n";

/** The columns and rows for N pages on a sheet of the given orientation. */
export function getGrid(pagesPerSheet: PagesPerSheet, landscape: boolean) {
  switch (pagesPerSheet) {
    case 2:
      return landscape ? { columns: 2, rows: 1 } : { columns: 1, rows: 2 };
    case 4:
      return { columns: 2, rows: 2 };
    case 6:
      return landscape ? { columns: 3, rows: 2 } : { columns: 2, rows: 3 };
    case 9:
      return { columns: 3, rows: 3 };
    case 16:
      return { columns: 4, rows: 4 };
  }
}

/** The column and row (from the top left) of each slot on a sheet, in reading order. */
export function getCellOrder(columns: number, rows: number, order: ReadingOrder) {
  const cells: { column: number; row: number }[] = [];
  if (order === "z") {
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) cells.push({ column, row });
    }
  } else {
    for (let column = 0; column < columns; column += 1) {
      for (let row = 0; row < rows; row += 1) cells.push({ column, row });
    }
  }
  return cells;
}

/** One side of a folded sheet: the page index on each half, or `null` for a blank. */
export interface BookletSide {
  left: number | null;
  right: number | null;
  /** 0 for the outermost sheet, increasing toward the center of the booklet. */
  sheet: number;
}

/**
 * Saddle-stitch imposition: pads the page count to a multiple of four and returns each sheet's
 * front then back, so printing double-sided (flipping on the short edge), stacking, and
 * folding the stack reads in order.
 */
export function getBookletSides(pageCount: number): BookletSide[] {
  const paddedCount = Math.max(4, Math.ceil(pageCount / 4) * 4);
  const sides: BookletSide[] = [];
  function pageOrBlank(index: number) {
    return index < pageCount ? index : null;
  }
  for (let sheet = 0; sheet < paddedCount / 4; sheet += 1) {
    sides.push(
      {
        left: pageOrBlank(paddedCount - 1 - 2 * sheet),
        right: pageOrBlank(2 * sheet),
        sheet,
      },
      {
        left: pageOrBlank(2 * sheet + 1),
        right: pageOrBlank(paddedCount - 2 - 2 * sheet),
        sheet,
      },
    );
  }
  return sides;
}

/**
 * How far a sheet's pages move toward the spine to cancel creep, the way inner sheets of a
 * thick booklet stick out past the outer ones: nothing for the outer sheet, the full amount for
 * the innermost.
 */
export function getCreepShift(sheet: number, sheetCount: number, creep: number) {
  return sheetCount <= 1 ? 0 : (creep * sheet) / (sheetCount - 1);
}

/** Scales content to fit a cell, keeping its proportions, and centers it. */
export function fitInCell(
  contentWidth: number,
  contentHeight: number,
  cellWidth: number,
  cellHeight: number,
) {
  const scale = Math.min(cellWidth / contentWidth, cellHeight / contentHeight);
  return {
    height: contentHeight * scale,
    offsetX: (cellWidth - contentWidth * scale) / 2,
    offsetY: (cellHeight - contentHeight * scale) / 2,
    scale,
    width: contentWidth * scale,
  };
}

/**
 * Where to draw an embedded page (its unrotated box `width` × `height`) so it appears as viewers
 * show it, honoring its `/Rotate`, with its displayed bottom-left corner at `x`, `y`.
 * pdf-lib rotates counterclockwise around the drawing origin.
 */
export function getRotatedPlacement(
  width: number,
  height: number,
  rotation: PageRotation,
  scale: number,
  x: number,
  y: number,
) {
  switch (rotation) {
    case 0:
      return { rotate: 0, x, y };
    case 90:
      return { rotate: -90, x, y: y + width * scale };
    case 180:
      return { rotate: 180, x: x + width * scale, y: y + height * scale };
    case 270:
      return { rotate: 90, x: x + height * scale, y };
  }
}
