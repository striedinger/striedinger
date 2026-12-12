export type SplitMode = "grid" | "tile";
export type TileOrder = "reading" | "posting";

export interface SplitOptions {
  readonly columns: number;
  readonly mode: SplitMode;
  readonly rows: number;
  readonly squareTiles: boolean;
  readonly tileHeight: number;
  readonly tileWidth: number;
}

export interface Tile {
  readonly column: number;
  readonly height: number;
  readonly row: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

interface Region {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export const maxTiles = 400;
export const maxGridSide = 20;

function clampCount(value: number, limit: number) {
  return Number.isFinite(value) ? Math.min(limit, Math.max(1, Math.round(value))) : 1;
}

export function getSplitRegion(width: number, height: number, options: SplitOptions): Region {
  if (options.mode !== "grid" || !options.squareTiles) return { x: 0, y: 0, width, height };
  const columns = clampCount(options.columns, maxGridSide);
  const rows = clampCount(options.rows, maxGridSide);
  const cell = Math.floor(Math.min(width / columns, height / rows));
  const regionWidth = cell * columns;
  const regionHeight = cell * rows;
  return {
    x: Math.floor((width - regionWidth) / 2),
    y: Math.floor((height - regionHeight) / 2),
    width: regionWidth,
    height: regionHeight,
  };
}

function divide(start: number, length: number, parts: number) {
  return Array.from({ length: parts }, function createSpan(_, index) {
    const from = start + Math.round((index * length) / parts);
    const to = start + Math.round(((index + 1) * length) / parts);
    return { size: to - from, start: from };
  });
}

function step(start: number, length: number, size: number) {
  const safeSize = Math.max(1, Math.round(size));
  return Array.from({ length: Math.ceil(length / safeSize) }, function createSpan(_, index) {
    const from = start + index * safeSize;
    return { size: Math.min(safeSize, start + length - from), start: from };
  });
}

export function computeTiles(width: number, height: number, options: SplitOptions): Tile[] {
  const region = getSplitRegion(width, height, options);
  const isGrid = options.mode === "grid";
  const columnSpans = isGrid
    ? divide(region.x, region.width, clampCount(options.columns, maxGridSide))
    : step(region.x, region.width, Number.isFinite(options.tileWidth) ? options.tileWidth : width);
  const rowSpans = isGrid
    ? divide(region.y, region.height, clampCount(options.rows, maxGridSide))
    : step(
        region.y,
        region.height,
        Number.isFinite(options.tileHeight) ? options.tileHeight : height,
      );
  if (columnSpans.length * rowSpans.length > maxTiles) return [];
  return rowSpans.flatMap(function createRow(
    rowSpan: { readonly size: number; readonly start: number },
    row,
  ) {
    return columnSpans
      .filter(function hasPixels(columnSpan: { readonly size: number; readonly start: number }) {
        return columnSpan.size > 0 && rowSpan.size > 0;
      })
      .map(function createTile(
        columnSpan: { readonly size: number; readonly start: number },
        column,
      ) {
        return {
          column,
          height: rowSpan.size,
          row,
          width: columnSpan.size,
          x: columnSpan.start,
          y: rowSpan.start,
        };
      });
  });
}

export function createTileName(
  baseName: string,
  tile: Tile,
  readingIndex: number,
  total: number,
  order: TileOrder,
  extension: string,
) {
  const number = order === "posting" ? total - readingIndex : readingIndex + 1;
  const padded = String(number).padStart(String(total).length, "0");
  return `${baseName}-${padded}-r${tile.row + 1}c${tile.column + 1}.${extension}`;
}
