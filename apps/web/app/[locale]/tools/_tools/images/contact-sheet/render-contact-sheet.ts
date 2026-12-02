import type { DrawingContext } from "../batch-shared/drawing-canvas";
import type { CollectedImage } from "../batch-shared/use-image-collection";

import { formatBytes } from "../../../../../../lib/format-bytes";
import { createDrawingCanvas, getDrawingContext } from "../batch-shared/drawing-canvas";
import {
  fitInCell,
  getSheetMetrics,
  type ContactSheetOptions,
  type SheetPage,
} from "./contact-sheet-layout";

export interface CaptionFields {
  dimensions: boolean;
  fileName: boolean;
  fileSize: boolean;
}

interface SheetStyle {
  background: string;
  captions: CaptionFields;
  /** Shown above the thumbnails; with several sheets, followed by the sheet number. */
  title: string;
}

const fontFamily = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Black or white, whichever reads better on the background. */
export function getContrastingTextColor(background: string) {
  const hex = /^#?([\da-f]{6})$/i.exec(background)?.[1];
  if (!hex) return "#1c1c1e";
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map(function readChannel(offset) {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.039_28 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return luminance > 0.4 ? "#1c1c1e" : "#f2f2f7";
}

function fitText(context: DrawingContext, text: string, maxWidth: number) {
  if (context.measureText(text).width <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (context.measureText(`${text.slice(0, middle)}…`).width <= maxWidth) low = middle;
    else high = middle - 1;
  }
  return `${text.slice(0, low)}…`;
}

function getCaptionLines(image: CollectedImage, captions: CaptionFields) {
  return [
    captions.fileName ? image.file.name : null,
    captions.dimensions ? `${image.width} × ${image.height}` : null,
    captions.fileSize ? formatBytes(image.file.size) : null,
  ].filter(function isShown(line): line is string {
    return line !== null;
  });
}

/** Draws one sheet, optionally scaled down for a preview: background, title, thumbnails in their cells, and captions. */
export function renderContactSheet(
  page: SheetPage,
  pageIndex: number,
  pageCount: number,
  images: readonly CollectedImage[],
  options: ContactSheetOptions,
  style: SheetStyle,
  scale = 1,
) {
  const canvas = createDrawingCanvas(page.width * scale, page.height * scale);
  const context = getDrawingContext(canvas);
  context.scale(scale, scale);
  const metrics = getSheetMetrics(options);
  const textColor = getContrastingTextColor(style.background);
  context.fillStyle = style.background;
  context.fillRect(0, 0, page.width, page.height);
  context.textBaseline = "top";

  if (metrics.titleHeight > 0) {
    context.fillStyle = textColor;
    context.font = `600 ${metrics.titleFontSize}px ${fontFamily}`;
    const title = pageCount > 1 ? `${style.title}  ·  ${pageIndex + 1}/${pageCount}` : style.title;
    context.fillText(
      fitText(context, title, page.width - options.padding * 2),
      options.padding,
      options.padding + Math.round((metrics.titleHeight - metrics.titleFontSize) / 2),
    );
  }

  context.font = `${metrics.fontSize}px ${fontFamily}`;
  for (const cell of page.cells) {
    const image = images[cell.index];
    if (!image?.bitmap) continue;
    const box = fitInCell(image, cell);
    context.drawImage(image.bitmap, box.x, box.y, box.width, box.height);
    context.fillStyle = textColor;
    for (const [line, text] of getCaptionLines(image, style.captions).entries()) {
      context.globalAlpha = line === 0 ? 1 : 0.7;
      context.fillText(
        fitText(context, text, cell.size),
        cell.x,
        cell.captionY + line * metrics.lineHeight,
      );
    }
    context.globalAlpha = 1;
  }
  return canvas;
}
