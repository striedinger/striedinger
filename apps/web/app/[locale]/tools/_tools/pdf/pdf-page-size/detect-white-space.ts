import type { PDFDocumentProxy } from "pdfjs-dist";

import type { DisplayMargins } from "./page-boxes";

import { releaseCanvas, renderPdfPage } from "../documents-shared/render-pdf-page";
import { findContentBounds } from "./page-boxes";

const detectionScale = 0.75;
const padding = 4;

/** Renders a page small and measures the blank margins around its content, in points. */
export async function detectWhiteSpace(
  document: PDFDocumentProxy,
  pageNumber: number,
): Promise<DisplayMargins | undefined> {
  const rendered = await renderPdfPage(document, pageNumber, detectionScale);
  try {
    const { height, width } = rendered.canvas;
    const bounds = findContentBounds(
      rendered.context.getImageData(0, 0, width, height).data,
      width,
      height,
    );
    if (!bounds) return undefined;
    return {
      bottom: Math.max(0, Math.floor((height - bounds.bottom) / detectionScale - padding)),
      left: Math.max(0, Math.floor(bounds.left / detectionScale - padding)),
      right: Math.max(0, Math.floor((width - bounds.right) / detectionScale - padding)),
      top: Math.max(0, Math.floor(bounds.top / detectionScale - padding)),
    };
  } finally {
    releaseCanvas(rendered.canvas);
  }
}
