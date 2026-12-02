import type { CanvasLimits } from "../batch-shared/canvas-limits";

export interface ContactSheetOptions {
  /** Caption lines under each thumbnail, from 0 to 3. */
  captionLines: number;
  columns: number;
  gap: number;
  hasTitle: boolean;
  padding: number;
  /** Images per sheet; 0 puts them all on one sheet unless the canvas limits split it. */
  perSheet: number;
  thumbnailSize: number;
}

interface SheetMetrics {
  captionHeight: number;
  fontSize: number;
  lineHeight: number;
  titleFontSize: number;
  titleHeight: number;
}

interface SheetCell {
  /** Where the captions' first line starts. */
  captionY: number;
  /** The image's index across all sheets. */
  index: number;
  size: number;
  x: number;
  y: number;
}

export interface SheetPage {
  cells: SheetCell[];
  height: number;
  width: number;
}

interface Size {
  height: number;
  width: number;
}

function wholeNumber(value: number, minimum: number) {
  return Number.isFinite(value) ? Math.max(minimum, Math.round(value)) : minimum;
}

/** Caption and title text sizes that scale with the thumbnails. */
export function getSheetMetrics(options: ContactSheetOptions): SheetMetrics {
  const thumbnailSize = wholeNumber(options.thumbnailSize, 16);
  const fontSize = Math.min(28, Math.max(11, Math.round(thumbnailSize * 0.075)));
  const lineHeight = Math.round(fontSize * 1.35);
  const captionLines = Math.min(3, wholeNumber(options.captionLines, 0));
  const titleFontSize = Math.round(fontSize * 1.8);
  return {
    captionHeight: captionLines > 0 ? Math.round(fontSize * 0.5) + captionLines * lineHeight : 0,
    fontSize,
    lineHeight,
    titleFontSize,
    titleHeight: options.hasTitle ? Math.round(titleFontSize * 1.6) : 0,
  };
}

/**
 * Lays out `count` thumbnails in square cells across one or more sheets. Sheets split at the
 * chosen count per sheet, and sooner when a sheet would exceed the canvas limits.
 */
export function computeContactSheet(
  count: number,
  options: ContactSheetOptions,
  limits: CanvasLimits,
): SheetPage[] {
  const columns = wholeNumber(options.columns, 1);
  const size = wholeNumber(options.thumbnailSize, 16);
  const gap = wholeNumber(options.gap, 0);
  const padding = wholeNumber(options.padding, 0);
  const metrics = getSheetMetrics(options);
  const cellHeight = size + metrics.captionHeight;
  const width = padding * 2 + columns * size + (columns - 1) * gap;
  const top = padding + (metrics.titleHeight > 0 ? metrics.titleHeight + gap : 0);
  const maxHeight = Math.min(limits.maxSide, Math.floor(limits.maxArea / width));
  const rowsThatFit = Math.max(
    1,
    Math.floor((maxHeight - top - padding + gap) / (cellHeight + gap)),
  );
  const requested = wholeNumber(options.perSheet, 0);
  const perPage = Math.min(requested > 0 ? requested : count, rowsThatFit * columns);
  const pages: SheetPage[] = [];
  for (let start = 0; start < count; start += Math.max(1, perPage)) {
    const pageCount = Math.min(perPage, count - start);
    const rows = Math.ceil(pageCount / columns);
    const cells = Array.from({ length: pageCount }, function placeCell(_, offset) {
      const column = offset % columns;
      const row = Math.floor(offset / columns);
      const y = top + row * (cellHeight + gap);
      return {
        captionY: y + size + Math.round(metrics.fontSize * 0.5),
        index: start + offset,
        size,
        x: padding + column * (size + gap),
        y,
      };
    });
    pages.push({ cells, height: top + rows * cellHeight + (rows - 1) * gap + padding, width });
  }
  return pages;
}

/** Fits an image inside a square cell, centered, without enlarging it past its own size. */
export function fitInCell(image: Size, cell: Pick<SheetCell, "size" | "x" | "y">) {
  const scale = Math.min(1, cell.size / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  return {
    height,
    width,
    x: cell.x + Math.round((cell.size - width) / 2),
    y: cell.y + Math.round((cell.size - height) / 2),
  };
}
