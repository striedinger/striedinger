import type { PDFDocumentProxy } from "pdfjs-dist";

import { canvasToBlob, type CanvasImageType } from "../../../../../../lib/tools/images";
import { renderPdfPage } from "../shared/pdfjs-document";

export interface PageImageRequest {
  background: "white" | "transparent";
  /** Dots per inch; 72 draws a page at its size in points. */
  dpi: number;
  pages: readonly number[];
  /** From 0 to 1, for JPEG and WebP. */
  quality: number;
  type: CanvasImageType;
}

export interface RenderedPageImage {
  blob: Blob;
  height: number;
  pageNumber: number;
  width: number;
}

/** Browsers refuse or silently blank canvases past about this many pixels. */
const maximumPixels = 120_000_000;
const maximumSide = 16_384;

/** The render scale for a page at a DPI, reduced so the canvas stays within browser limits. */
export function getSafeScale(widthPoints: number, heightPoints: number, dpi: number) {
  const scale = dpi / 72;
  const width = widthPoints * scale;
  const height = heightPoints * scale;
  const limit = Math.min(
    1,
    maximumSide / Math.max(width, height),
    Math.sqrt(maximumPixels / (width * height)),
  );
  return scale * limit;
}

/** Renders the requested pages one at a time and hands each encoded image over as it is ready. */
export async function renderPageImages(
  document: PDFDocumentProxy,
  request: PageImageRequest,
  onImage: (image: RenderedPageImage) => void,
  signal?: AbortSignal,
) {
  const background =
    request.background === "transparent" && request.type !== "image/jpeg"
      ? "transparent"
      : "#ffffff";
  for (const pageNumber of request.pages) {
    signal?.throwIfAborted();
    // oxlint-disable-next-line no-await-in-loop -- One page at a time bounds canvas memory.
    const page = await document.getPage(pageNumber);
    try {
      const viewport = page.getViewport({ scale: 1 });
      // oxlint-disable-next-line no-await-in-loop -- One page at a time bounds canvas memory.
      const canvas = await renderPdfPage(page, {
        background,
        scale: getSafeScale(viewport.width, viewport.height, request.dpi),
        signal,
      });
      // oxlint-disable-next-line no-await-in-loop -- One page at a time bounds canvas memory.
      const blob = await canvasToBlob(canvas, request.type, request.quality);
      onImage({ blob, height: canvas.height, pageNumber, width: canvas.width });
      canvas.width = 0;
      canvas.height = 0;
    } finally {
      page.cleanup();
    }
  }
}
