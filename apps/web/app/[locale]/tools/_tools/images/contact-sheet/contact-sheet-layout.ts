import type { CanvasLimits } from "../batch-shared/canvas-limits";

export interface ContactSheetOptions {
  readonly captionLines: number;
  readonly columns: number;
  readonly gap: number;
  readonly hasTitle: boolean;
  readonly padding: number;
  readonly perSheet: number;
  readonly thumbnailSize: number;
}

interface SheetMetrics {
  readonly captionHeight: number;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly titleFontSize: number;
  readonly titleHeight: number;
}

interface SheetCell {
  readonly captionY: number;
  readonly index: number;
  readonly size: number;
  readonly x: number;
  readonly y: number;
}

export interface SheetPage {
  readonly cells: readonly SheetCell[];
  readonly height: number;
  readonly width: number;
}

interface Size {
  readonly height: number;
  readonly width: number;
}

function wholeNumber(value: number, minimum: number) {
  return Number.isFinite(value) ? Math.max(minimum, Math.round(value)) : minimum;
}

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
