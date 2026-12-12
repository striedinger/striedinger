import type { PDFDocumentProxy } from "pdfjs-dist";

import { processBatch } from "../../../../../../lib/batch";
import { canvasToBlob, type CanvasImageType } from "../../../../../../lib/tools/images";
import { renderPdfPage } from "../shared/pdfjs-document";

export interface PageImageRequest {
  readonly background: "white" | "transparent";
  readonly dpi: number;
  readonly pages: readonly number[];
  readonly quality: number;
  readonly type: CanvasImageType;
}

export interface RenderedPageImage {
  readonly blob: Blob;
  readonly height: number;
  readonly pageNumber: number;
  readonly width: number;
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

export async function renderPageImages<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  request: PageImageRequest,
  onImage: (image: RenderedPageImage) => void,
  signal?: Readonly<AbortSignal>,
) {
  const background =
    request.background === "transparent" && request.type !== "image/jpeg"
      ? "transparent"
      : "#ffffff";
  for await (const pageNumber of processBatch(request.pages)) {
    signal?.throwIfAborted();

    const page = await document.getPage(pageNumber);
    try {
      const viewport = page.getViewport({ scale: 1 });

      const canvas = await renderPdfPage(page, {
        background,
        scale: getSafeScale(viewport.width, viewport.height, request.dpi),
        signal,
      });

      const blob = await canvasToBlob(canvas, request.type, request.quality);
      onImage({ blob, height: canvas.height, pageNumber, width: canvas.width });
      canvas.width = 0;
      canvas.height = 0;
    } finally {
      page.cleanup();
    }
  }
}
