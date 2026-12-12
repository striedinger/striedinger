import type { PDFPageProxy } from "pdfjs-dist";

import { canvasToBlob, type CanvasImageType } from "../../../../../../lib/tools/images";
import { getSafeScale } from "./render-page-images";

export interface PageRegion {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export function normalizeRegion(startX: number, startY: number, endX: number, endY: number) {
  const left = Math.max(0, Math.min(startX, endX));
  const top = Math.max(0, Math.min(startY, endY));
  const right = Math.min(1, Math.max(startX, endX));
  const bottom = Math.min(1, Math.max(startY, endY));
  return { height: bottom - top, width: right - left, x: left, y: top };
}

export async function renderPageRegion<PageType extends PDFPageProxy>(
  page: Readonly<PageType>,
  region: PageRegion,
  options: {
    readonly background: string;
    readonly dpi: number;
    readonly quality: number;
    readonly type: CanvasImageType;
  },
) {
  const natural = page.getViewport({ scale: 1 });
  const scale = getSafeScale(
    natural.width * region.width,
    natural.height * region.height,
    options.dpi,
  );
  const viewport = page.getViewport({ scale });
  const width = Math.max(1, Math.round(viewport.width * region.width));
  const height = Math.max(1, Math.round(viewport.height * region.height));
  const canvas = Object.assign(document.createElement("canvas"), { height, width });
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  await page.render({
    background: options.background,
    canvas,
    canvasContext: context,
    transform: [1, 0, 0, 1, -viewport.width * region.x, -viewport.height * region.y],
    viewport,
  }).promise;
  const blob = await canvasToBlob(canvas, options.type, options.quality);
  canvas.width = 0;
  canvas.height = 0;
  return { blob, height, width };
}
