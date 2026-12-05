import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

import { openPdfDocument } from "../../../../pdf/open-pdf-document";

/**
 * Opens PDF bytes with pdf.js (loaded on first use, with the app's self-hosted fonts and
 * character maps). The bytes are copied because pdf.js hands its buffer to its worker.
 * Call `destroy()` on the result when done with it.
 */
export async function openPdfjsDocument(
  bytes: Uint8Array,
  options: Partial<DocumentInitParameters> = {},
): Promise<PDFDocumentProxy> {
  const loadingTask = await openPdfDocument({ ...options, data: bytes.slice() });
  try {
    return await loadingTask.promise;
  } catch (error) {
    await loadingTask.destroy();
    throw error;
  }
}

type PageCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface RenderPdfPageOptions {
  /** Any canvas fill style; `transparent` keeps the page's transparency. Defaults to white. */
  background?: string;
  /** Extra clockwise rotation in degrees, added to the page's own. */
  rotation?: number;
  /** 1 draws a page at 72 DPI, its size in points. */
  scale: number;
  signal?: AbortSignal | undefined;
}

/**
 * Draws a page onto a new canvas, an OffscreenCanvas in workers and a canvas element on the
 * main thread. Aborting the signal cancels the render. Shrink the canvas to 0 × 0 when done to
 * give its memory back promptly, which iOS Safari needs.
 */
export async function renderPdfPage(
  page: PDFPageProxy,
  { background = "#ffffff", rotation = 0, scale, signal }: RenderPdfPageOptions,
): Promise<PageCanvas> {
  signal?.throwIfAborted();
  const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
  const width = Math.max(1, Math.ceil(viewport.width));
  const height = Math.max(1, Math.ceil(viewport.height));
  const canvas: PageCanvas =
    typeof document === "undefined"
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement("canvas"), { width, height });
  const context = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  const renderTask = page.render({
    background: background === "transparent" ? "rgba(0,0,0,0)" : background,
    canvas: canvas as HTMLCanvasElement,
    canvasContext: context,
    viewport,
  });
  function cancelRender() {
    renderTask.cancel();
  }
  signal?.addEventListener("abort", cancelRender, { once: true });
  try {
    await renderTask.promise;
    return canvas;
  } catch (error) {
    canvas.width = 0;
    canvas.height = 0;
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancelRender);
  }
}
