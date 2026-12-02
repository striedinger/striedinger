import type { PDFDocumentProxy } from "pdfjs-dist";

/** A page drawn onto a white canvas at a scale of pixels per point. */
export interface RenderedPdfPage {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  /** The page as displayed, in points. */
  displayHeight: number;
  displayWidth: number;
  scale: number;
}

/**
 * Renders one page (1-based) with its annotations' appearances, upright as viewers show it.
 * Release the canvas with `releaseCanvas` when done, since iOS Safari caps canvas memory.
 */
export async function renderPdfPage(
  document: PDFDocumentProxy,
  pageNumber: number,
  scale: number,
): Promise<RenderedPdfPage> {
  const page = await document.getPage(pageNumber);
  try {
    const naturalViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!context) throw new Error("Canvas is unavailable in this browser.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return {
      canvas,
      context,
      displayHeight: naturalViewport.height,
      displayWidth: naturalViewport.width,
      scale,
    };
  } finally {
    page.cleanup();
  }
}

/** Shrinks a canvas so the browser can free its pixels right away. */
export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 1;
  canvas.height = 1;
}
