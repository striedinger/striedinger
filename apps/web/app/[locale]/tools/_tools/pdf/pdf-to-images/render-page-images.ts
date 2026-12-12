import type { PDFDocumentProxy } from "pdfjs-dist";

import { canvasToBlob, type CanvasImageType } from "../../../../../../lib/tools/images";
import { renderPdfPage } from "../shared/pdfjs-document";

export interface PageImageRequest {
  background: "white" | "transparent";
  dpi: number;
  pages: readonly number[];
  quality: number;
  type: CanvasImageType;
}

export interface RenderedPageImage {
  blob: Blob;
  height: number;
  pageNumber: number;
  width: number;
}

const maximumPixels = 120_000_000;
const maximumSide = 16_384;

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
    // oxlint-disable-next-line no-await-in-loop
    const page = await document.getPage(pageNumber);
    try {
      const viewport = page.getViewport({ scale: 1 });
      // oxlint-disable-next-line no-await-in-loop
      const canvas = await renderPdfPage(page, {
        background,
        scale: getSafeScale(viewport.width, viewport.height, request.dpi),
        signal,
      });
      // oxlint-disable-next-line no-await-in-loop
      const blob = await canvasToBlob(canvas, request.type, request.quality);
      onImage({ blob, height: canvas.height, pageNumber, width: canvas.width });
      canvas.width = 0;
      canvas.height = 0;
    } finally {
      page.cleanup();
    }
  }
}
