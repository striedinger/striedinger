import type { PageRotation } from "../documents-shared/page-geometry";

export const pagesPerSheetOptions = [2, 4, 6, 9, 16] as const;

export type PagesPerSheet = (typeof pagesPerSheetOptions)[number];

export type ReadingOrder = "z" | "n";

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
    default:
      throw new RangeError("Unexpected pagesPerSheet");
  }
}

export function getCellOrder(columns: number, rows: number, order: ReadingOrder) {
  const cells: { readonly column: number; readonly row: number }[] = [];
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

export interface BookletSide {
  readonly left: number | null;
  readonly right: number | null;
  readonly sheet: number;
}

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

export function getCreepShift(sheet: number, sheetCount: number, creep: number) {
  return sheetCount <= 1 ? 0 : (creep * sheet) / (sheetCount - 1);
}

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
    default:
      throw new RangeError("Unexpected rotation");
  }
}
